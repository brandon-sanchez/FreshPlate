"""Measure how often the meal judge agrees with human labels, and what it costs."""

from __future__ import annotations

import asyncio
import math
import statistics
import time
from collections.abc import Callable, Mapping, Sequence
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, computed_field

from app.ai.agents.dish import dish_request
from app.ai.agents.meal_quality import MealCheck, MealVerdict, assess_meal, meal_verdict
from app.ai.eval.cases import DEFAULT_KITCHEN_BASICS
from app.ai.eval.judge_set import CRITERIA, Criterion, HumanLabel, JudgeCase
from app.ai.eval.usage import ModelUsage
from app.ai.llm.errors import ProviderError
from app.ai.llm.protocol import LLMProvider
from app.ai.llm.providers import GeminiProvider
from app.ai.llm.retry import PipelineDeadline, RetryPolicy
from app.ai.prompts.loader import PromptTemplate

_JUDGE_BUDGET_SECONDS = 60.0


class ModelPrice(BaseModel):
    """A model's standard-tier rates, in US dollars per million tokens.

    Thinking tokens bill at ``output``.
    """

    model_config = ConfigDict(frozen=True)

    input: float
    output: float


JUDGE_PRICES: dict[str, ModelPrice] = {
    "gemini-3.6-flash": ModelPrice(input=0.75, output=3.75),
    "gemini-3.5-flash-lite": ModelPrice(input=0.30, output=2.50),
}
"""Gemini Developer API standard rates read on 2026-11-16.

Flash rates double on 2027-01-01. Pass ``--price-in`` and ``--price-out``
to ``scripts.judge_agreement`` for a rate this table doesn't hold.
"""


class JudgeModelProvider(GeminiProvider):
    """``GeminiProvider`` pinned to ``model`` instead of the production model.

    It makes one attempt per call, so a failed call is reported, not retried.
    """

    def __init__(self, model: str, **kwargs: Any) -> None:
        """Call ``model`` with ``GeminiProvider``'s other arguments."""
        super().__init__(retry_policy=RetryPolicy(max_attempts=1), **kwargs)
        self._judge_model = model

    @property
    def model(self) -> str:
        """Return the model every call goes to."""
        return self._judge_model


class JudgeAnswer(BaseModel):
    """The judge's answer for one case, or why it gave none.

    Attributes:
        check: The judge's checklist, or None when the call failed.
        verdict: The verdict ``assess_meal`` returned, or None when the call
            failed.
        answers: The judge's answer to each labeled question, read the way
            ``meal_verdict`` reads the checklist, or None when the call
            failed. See ``production_answers``.
        error: The failure, or None when the judge answered.
        seconds: Wall time of the judge call, failed calls included.
    """

    model_config = ConfigDict(frozen=True)

    case_id: str
    check: MealCheck | None = None
    verdict: MealVerdict | None = None
    answers: dict[Criterion, bool] | None = None
    error: str | None = None
    seconds: float


def production_answers(check: MealCheck, case: JudgeCase) -> dict[Criterion, bool]:
    """Return the judge's answer to each labeled question as the feed uses it.

    The dish answer is whether ``meal_verdict`` would reject the recipe as
    the wrong dish, so a named dish counts the way the feed counts it:
    ``is_named_dish`` decides it, and ``is_requested_dish`` is ignored when
    the named dish wins. Foods the judge calls unlisted are left out,
    because labelers don't judge the kitchen.
    """
    verdict, _ = meal_verdict(
        check.model_copy(update={"unlisted_foods": []}),
        dish_request(case.preferences),
        DEFAULT_KITCHEN_BASICS,
    )
    return {
        "is_requested_dish": verdict != "wrong_dish",
        "realistic_portions": check.realistic_portions,
        "coherent_method": check.coherent_method,
    }


class _CheckRecorder:
    def __init__(self, provider: LLMProvider) -> None:
        self._provider = provider
        self.check: MealCheck | None = None

    async def generate(self, prompt: str, **kwargs: Any) -> Any:
        response = await self._provider.generate(prompt, **kwargs)
        if isinstance(response, MealCheck):
            self.check = response
        return response


async def judge_case(
    provider: LLMProvider,
    case: JudgeCase,
    *,
    prompt: PromptTemplate | None = None,
) -> JudgeAnswer:
    """Ask the production meal judge about one case.

    The call goes through ``assess_meal``, so the judge sees exactly the
    payload the feed sends it. The code portion check doesn't run, so every
    answer comes from the judge.

    Args:
        provider: The model the judge runs on. One call is made.
        case: The recipe and the request it answered.
        prompt: The judge prompt, or None to load ``assess_meals``.
    """
    recorder = _CheckRecorder(provider)
    started = time.monotonic()
    try:
        verdict, _ = await assess_meal(
            case.recipe,
            case.state(),
            recorder,
            prompt=prompt,
            deadline=PipelineDeadline(_JUDGE_BUDGET_SECONDS),
        )
    except ProviderError as exc:
        return JudgeAnswer(case_id=case.id, error=str(exc), seconds=_since(started))
    check = recorder.check
    if check is None:
        raise AssertionError("assess_meal returned without a MealCheck")
    return JudgeAnswer(
        case_id=case.id,
        check=check,
        verdict=verdict,
        answers=production_answers(check, case),
        seconds=_since(started),
    )


async def judge_cases(
    provider: LLMProvider,
    cases: Sequence[JudgeCase],
    *,
    prompt: PromptTemplate | None = None,
    concurrency: int = 4,
    on_answer: Callable[[JudgeAnswer], None] | None = None,
) -> list[JudgeAnswer]:
    """Run ``judge_case`` over ``cases``, ``concurrency`` calls at a time.

    Args:
        provider: The model the judge runs on.
        cases: The cases to judge.
        prompt: The judge prompt, or None to load ``assess_meals``.
        concurrency: Calls in flight at once, at least 1.
        on_answer: Called with each answer as it arrives, so a run that
            stops early keeps what it paid for.

    Returns:
        One answer per case, in case order. Makes exactly one provider
        call per case.
    """
    gate = asyncio.Semaphore(concurrency)

    async def one(case: JudgeCase) -> JudgeAnswer:
        async with gate:
            answer = await judge_case(provider, case, prompt=prompt)
        if on_answer is not None:
            on_answer(answer)
        return answer

    return list(await asyncio.gather(*(one(case) for case in cases)))


class CriterionAgreement(BaseModel):
    """How the judge's answers to one question line up with the labels.

    "Pass" is a yes. A case counts only when it is labeled and the judge
    answered.

    Attributes:
        criterion: A labeled question, or ``overall`` for all three
            answered yes.
        both_pass, both_fail: Cases where judge and label agree.
        judge_only_pass: The judge said yes and the label no: a bad recipe
            the judge would let through.
        judge_only_fail: The judge said no and the label yes: a good
            recipe the judge would throw away.
        disagreements: The case ids behind the last two counts.
    """

    model_config = ConfigDict(frozen=True)

    criterion: Criterion | Literal["overall"]
    both_pass: int
    both_fail: int
    judge_only_pass: int
    judge_only_fail: int
    disagreements: tuple[str, ...]

    @computed_field
    @property
    def compared(self) -> int:
        """Return the cases scored for this criterion."""
        return (
            self.both_pass
            + self.both_fail
            + self.judge_only_pass
            + self.judge_only_fail
        )

    @computed_field
    @property
    def agreement(self) -> float | None:
        """Return the share of compared cases where judge and label agree."""
        if not self.compared:
            return None
        return (self.both_pass + self.both_fail) / self.compared

    @computed_field
    @property
    def pass_recall(self) -> float | None:
        """Return the share of label passes the judge also passed (TPR)."""
        labeled = self.both_pass + self.judge_only_fail
        return self.both_pass / labeled if labeled else None

    @computed_field
    @property
    def fail_recall(self) -> float | None:
        """Return the share of label fails the judge also failed (TNR).

        None when no labeled case fails, which means the set can't show
        whether the judge catches bad recipes.
        """
        labeled = self.both_fail + self.judge_only_pass
        return self.both_fail / labeled if labeled else None

    @computed_field
    @property
    def kappa(self) -> float | None:
        """Return Cohen's kappa, agreement corrected for chance.

        None when there is nothing to compare or both sides gave one
        answer to every case, where chance agreement is total.
        """
        n = self.compared
        if not n:
            return None
        judge_pass = (self.both_pass + self.judge_only_pass) / n
        label_pass = (self.both_pass + self.judge_only_fail) / n
        chance = judge_pass * label_pass + (1 - judge_pass) * (1 - label_pass)
        if chance == 1:
            return None
        return ((self.both_pass + self.both_fail) / n - chance) / (1 - chance)


def criterion_agreement(
    criterion: Criterion | Literal["overall"],
    answers: Sequence[JudgeAnswer],
    labels: Mapping[str, HumanLabel],
) -> CriterionAgreement:
    """Compare the judge with the labels on ``criterion`` or ``overall``."""
    counts = {
        "both_pass": 0,
        "both_fail": 0,
        "judge_only_pass": 0,
        "judge_only_fail": 0,
    }
    disagreements: list[str] = []
    for answer in answers:
        label = labels.get(answer.case_id)
        if label is None or answer.answers is None:
            continue
        if criterion == "overall":
            judge = all(answer.answers.values())
            human = label.passes
        else:
            judge = answer.answers[criterion]
            human = getattr(label, criterion)
        if judge == human:
            counts["both_pass" if judge else "both_fail"] += 1
        else:
            counts["judge_only_pass" if judge else "judge_only_fail"] += 1
            disagreements.append(answer.case_id)
    return CriterionAgreement(
        criterion=criterion, **counts, disagreements=tuple(disagreements)
    )


class AgreementReport(BaseModel):
    """One judge model's agreement with the labels, with its latency and cost.

    Attributes:
        model: The model the judge ran on.
        cases: Cases judged.
        labeled: Judged cases that have a label.
        judge_failures: Case ids whose call failed, with the error.
        kitchen_rejections: Case ids the feed would reject because the judge
            named a food outside the kitchen. Labels don't cover this, so
            it isn't scored.
        criteria: Agreement per labeled question, then ``overall``.
        seconds_p50, seconds_p95, seconds_max: Judge call wall time over
            every case, failed calls included. None when no case ran.
        usage: Calls and tokens, from the provider's call records. Empty
            when the provider logs none, as ``FakeProvider`` does.
        cost_usd: ``usage`` priced at ``price``, or None without a price.
    """

    model_config = ConfigDict(frozen=True)

    model: str
    cases: int
    labeled: int
    judge_failures: dict[str, str]
    kitchen_rejections: tuple[str, ...]
    criteria: tuple[CriterionAgreement, ...]
    seconds_p50: float | None
    seconds_p95: float | None
    seconds_max: float | None
    usage: tuple[ModelUsage, ...]
    cost_usd: float | None

    def render(self) -> str:
        """Return the report as the text scorecard the CLI prints."""
        lines = [
            f"Meal judge agreement: {self.model}",
            f"Cases judged {self.cases}, labeled {self.labeled}, "
            f"judge failures {len(self.judge_failures)}",
            "",
            f"{'Criterion':<20}{'N':>4}{'Agree':>8}{'TPR':>8}{'TNR':>8}"
            f"{'Kappa':>8}  Judge yes/label no, judge no/label yes",
        ]
        for row in self.criteria:
            lines.append(
                f"{row.criterion:<20}{row.compared:>4}{_pct(row.agreement):>8}"
                f"{_pct(row.pass_recall):>8}{_pct(row.fail_recall):>8}"
                f"{_num(row.kappa):>8}  {row.judge_only_pass}, {row.judge_only_fail}"
            )
        lines += [
            "",
            f"Judge seconds  p50 {_num(self.seconds_p50)}, "
            f"p95 {_num(self.seconds_p95)}, max {_num(self.seconds_max)}",
            f"Cost (USD)     {_num(self.cost_usd, 4)}",
        ]
        lines += [
            f"  {row.response_model}: {row.calls} calls, {row.failed_calls} failed, "
            f"{row.prompt_tokens} in, {row.output_tokens} out, "
            f"{row.thinking_tokens} thinking"
            for row in self.usage
        ]
        disagreements = [row for row in self.criteria if row.disagreements]
        if disagreements:
            lines += ["", "Disagreements"]
            lines += [
                f"  {row.criterion}: {', '.join(row.disagreements)}"
                for row in disagreements
            ]
        if self.kitchen_rejections:
            lines += [
                "",
                "Rejected for foods outside the kitchen (not scored): "
                + ", ".join(self.kitchen_rejections),
            ]
        if self.judge_failures:
            lines += ["", "Judge failures"]
            lines += [f"  {key}: {error}" for key, error in self.judge_failures.items()]
        return "\n".join(lines)


def agreement_report(
    model: str,
    answers: Sequence[JudgeAnswer],
    labels: Mapping[str, HumanLabel],
    *,
    usage: Sequence[ModelUsage] = (),
    price: ModelPrice | None = None,
) -> AgreementReport:
    """Score ``answers`` against ``labels`` and total the run's latency and cost."""
    seconds = sorted(answer.seconds for answer in answers)
    return AgreementReport(
        model=model,
        cases=len(answers),
        labeled=sum(answer.case_id in labels for answer in answers),
        judge_failures={a.case_id: a.error for a in answers if a.error is not None},
        kitchen_rejections=tuple(
            a.case_id for a in answers if a.verdict == "unsupported_ingredient"
        ),
        criteria=tuple(
            criterion_agreement(criterion, answers, labels)
            for criterion in (*CRITERIA, "overall")
        ),
        seconds_p50=statistics.median(seconds) if seconds else None,
        seconds_p95=_percentile(seconds, 0.95),
        seconds_max=seconds[-1] if seconds else None,
        usage=tuple(usage),
        cost_usd=None if price is None else usage_cost(usage, price),
    )


def usage_cost(usage: Sequence[ModelUsage], price: ModelPrice) -> float:
    """Return the US dollars ``usage`` bills at ``price``."""
    input_tokens = sum(row.prompt_tokens for row in usage)
    output_tokens = sum(row.output_tokens + row.thinking_tokens for row in usage)
    return (input_tokens * price.input + output_tokens * price.output) / 1_000_000


def _since(started: float) -> float:
    return round(time.monotonic() - started, 3)


def _percentile(ordered: Sequence[float], share: float) -> float | None:
    """Return the nearest-rank percentile of already sorted values."""
    if not ordered:
        return None
    return ordered[max(1, math.ceil(len(ordered) * share)) - 1]


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{value * 100:5.1f}"


def _num(value: float | None, digits: int = 2) -> str:
    return "-" if value is None else f"{value:.{digits}f}"
