import json
from types import SimpleNamespace

import pytest

from app.ai.agents.meal_quality import MealCheck
from app.ai.eval.agreement import (
    JUDGE_PRICES,
    JudgeAnswer,
    JudgeModelProvider,
    ModelPrice,
    agreement_report,
    criterion_agreement,
    judge_case,
    judge_cases,
    production_answers,
    usage_cost,
)
from app.ai.eval.judge_set import HumanLabel, fixture_case, load_judge_set
from app.ai.eval.usage import ModelUsage, recorded_gemini_calls, summarize_calls
from app.ai.llm.providers import FakeProvider
from app.ai.prompts.loader import load_prompt
from scripts import judge_agreement
from tests.recipe_fakes import ELIGIBLE

CASE = fixture_case(
    {
        "name": "pasta",
        "preferences": {"meal": "Dinner"},
        "recipe": {
            "title": "Tomato pasta",
            "cook_time_minutes": 20,
            "servings": 2,
            "ingredients": [
                {
                    "name": "Pasta",
                    "inventory_item_id": "pasta",
                    "use_amount": 200,
                    "unit": "g",
                }
            ],
            "steps": ["Boil the pasta.", "Toss with sauce."],
        },
    }
)


class RecordingProvider(FakeProvider):
    def __init__(self, responses):
        super().__init__(responses)
        self.calls: list[dict] = []

    async def generate(self, prompt, **kwargs):
        self.calls.append({"prompt": prompt, **kwargs})
        return await super().generate(prompt, **kwargs)


def label(case_id, recipe_hash="unchecked", **answers):
    return HumanLabel(
        case_id=case_id,
        recipe_hash=recipe_hash,
        **{
            "is_requested_dish": True,
            "realistic_portions": True,
            "coherent_method": True,
            **answers,
        },
    )


def answer(case_id, seconds=1.0, **checks):
    check = MealCheck.model_validate({**ELIGIBLE, **checks})
    return JudgeAnswer(
        case_id=case_id,
        check=check,
        answers=production_answers(check, CASE),
        seconds=seconds,
    )


@pytest.mark.asyncio
async def test_judge_case_sends_the_production_payload_and_keeps_every_answer():
    provider = RecordingProvider([{**ELIGIBLE, "coherent_method": False}])

    result = await judge_case(provider, CASE)

    assert result.error is None
    assert result.check.coherent_method is False
    assert result.check.is_requested_dish is True
    call = provider.calls[0]
    assert call["response_model"] is MealCheck
    assert call["system_instruction"] == load_prompt("assess_meals").system
    payload = json.loads(call["prompt"])
    assert payload["requested_dish"] == "meal"
    assert payload["kitchen_items"] == [
        {"name": "Pasta", "quantity": 400.0, "unit": "g", "recipe_names": ["Pasta"]}
    ]


@pytest.mark.asyncio
async def test_judge_case_reports_a_failed_call_instead_of_raising():
    provider = FakeProvider([RuntimeError("boom")])

    result = await judge_case(provider, CASE)

    assert result.check is None
    assert result.error == "FakeProvider failed"


@pytest.mark.asyncio
async def test_judge_case_uses_the_prompt_it_is_given():
    provider = RecordingProvider([ELIGIBLE])
    prompt = load_prompt("assess_meals").model_copy(update={"thinking": "low"})

    await judge_case(provider, CASE, prompt=prompt)

    assert provider.calls[0]["thinking"] == "low"


@pytest.mark.asyncio
async def test_judge_cases_makes_one_call_per_case_and_keeps_case_order():
    cases = [CASE.model_copy(update={"id": f"c{n}"}) for n in range(5)]
    provider = RecordingProvider([ELIGIBLE] * 5)

    answers = await judge_cases(provider, cases, concurrency=2)

    assert [a.case_id for a in answers] == ["c0", "c1", "c2", "c3", "c4"]
    assert len(provider.calls) == 5
    assert provider.pending == 0


def test_criterion_agreement_counts_each_kind_of_agreement_and_disagreement():
    answers = [
        answer("a"),
        answer("b", is_requested_dish=False),
        answer("c"),
        answer("d", is_requested_dish=False),
        answer("unlabeled"),
        JudgeAnswer(case_id="failed", error="boom", seconds=9),
    ]
    labels = {
        "a": label("a"),
        "b": label("b", is_requested_dish=False),
        "c": label("c", is_requested_dish=False),
        "d": label("d"),
        "failed": label("failed"),
    }

    row = criterion_agreement("is_requested_dish", answers, labels)

    assert (row.both_pass, row.both_fail) == (1, 1)
    assert (row.judge_only_pass, row.judge_only_fail) == (1, 1)
    assert row.disagreements == ("c", "d")
    assert row.compared == 4
    assert row.agreement == 0.5
    assert row.pass_recall == 0.5
    assert row.fail_recall == 0.5
    assert row.kappa == pytest.approx(0.0)


def test_overall_agreement_needs_all_three_answers_to_pass():
    answers = [answer("a", coherent_method=False), answer("b")]
    labels = {"a": label("a"), "b": label("b", realistic_portions=False)}

    row = criterion_agreement("overall", answers, labels)

    assert (row.judge_only_fail, row.judge_only_pass) == (1, 1)


def test_rates_are_none_when_the_set_cannot_show_them():
    row = criterion_agreement("coherent_method", [answer("a")], {"a": label("a")})

    assert row.agreement == 1.0
    assert row.fail_recall is None
    assert row.kappa is None
    assert criterion_agreement("coherent_method", [], {}).agreement is None


def test_perfect_agreement_on_a_mixed_set_has_kappa_one():
    answers = [answer("a"), answer("b", coherent_method=False)]
    labels = {"a": label("a"), "b": label("b", coherent_method=False)}

    assert criterion_agreement("coherent_method", answers, labels).kappa == 1.0


def test_kappa_corrects_a_lopsided_set_for_chance():
    answers = [answer(f"p{n}") for n in range(8)] + [
        answer("f0", coherent_method=False),
        answer("f1"),
    ]
    labels = {a.case_id: label(a.case_id) for a in answers[:8]}
    labels |= {
        "f0": label("f0", coherent_method=False),
        "f1": label("f1", coherent_method=False),
    }

    row = criterion_agreement("coherent_method", answers, labels)

    assert row.agreement == 0.9
    assert row.fail_recall == 0.5
    assert row.kappa == pytest.approx((0.9 - 0.74) / 0.26)


def test_a_named_dish_counts_as_the_requested_dish_when_it_wins():
    named = CASE.model_copy(
        update={"preferences": {"meal": "Dinner", "occasion": "Caesar salad"}}
    )
    side = MealCheck.model_validate(
        {**ELIGIBLE, "names_a_dish": True, "is_requested_dish": False}
    )
    other = side.model_copy(update={"is_named_dish": False})

    assert production_answers(side, named)["is_requested_dish"] is True
    assert production_answers(other, named)["is_requested_dish"] is False
    assert production_answers(side, CASE)["is_requested_dish"] is False


def test_kitchen_rejections_are_listed_but_not_scored():
    rejected = JudgeAnswer(
        case_id="k",
        check=MealCheck.model_validate({**ELIGIBLE, "unlisted_foods": ["Saffron"]}),
        verdict="unsupported_ingredient",
        answers=production_answers(MealCheck.model_validate(ELIGIBLE), CASE),
        seconds=1.0,
    )

    report = agreement_report("m", [rejected], {"k": label("k")})

    assert report.kitchen_rejections == ("k",)
    assert report.criteria[-1].both_pass == 1
    assert "outside the kitchen (not scored): k" in report.render()


def test_report_totals_latency_failures_and_cost():
    answers = [answer(f"c{n}", seconds=float(n)) for n in range(1, 21)] + [
        JudgeAnswer(case_id="x", error="timeout", seconds=60.0)
    ]
    usage = [
        ModelUsage(
            response_model="MealCheck",
            calls=21,
            failed_calls=1,
            prompt_tokens=1_000_000,
            output_tokens=100_000,
            thinking_tokens=100_000,
        )
    ]
    price = ModelPrice(input=0.30, output=2.50)

    report = agreement_report(
        "gemini-3.5-flash-lite", answers, {"c1": label("c1")}, usage=usage, price=price
    )

    assert (report.cases, report.labeled) == (21, 1)
    assert report.judge_failures == {"x": "timeout"}
    assert report.seconds_p50 == 11.0
    assert report.seconds_p95 == 20.0
    assert report.seconds_max == 60.0
    assert report.cost_usd == pytest.approx(0.30 + 0.5)
    assert [row.criterion for row in report.criteria] == [
        "is_requested_dish",
        "realistic_portions",
        "coherent_method",
        "overall",
    ]


def test_usage_cost_bills_thinking_at_the_output_rate():
    usage = [
        ModelUsage(
            response_model="MealCheck",
            calls=1,
            failed_calls=0,
            prompt_tokens=2000,
            output_tokens=300,
            thinking_tokens=100,
        )
    ]

    cost = usage_cost(usage, JUDGE_PRICES["gemini-3.6-flash"])

    assert cost == pytest.approx((2000 * 0.75 + 400 * 3.75) / 1_000_000)


class RecordingModels:
    def __init__(self):
        self.models: list[str] = []

    async def generate_content(self, *, model, **kwargs):
        self.models.append(model)
        return SimpleNamespace(
            text=json.dumps(ELIGIBLE),
            usage_metadata=SimpleNamespace(
                prompt_token_count=900,
                cached_content_token_count=0,
                candidates_token_count=200,
                thoughts_token_count=0,
            ),
        )


@pytest.mark.asyncio
async def test_judge_model_provider_calls_and_logs_the_model_it_is_given():
    models = RecordingModels()
    client = SimpleNamespace(aio=SimpleNamespace(models=models))
    provider = JudgeModelProvider(
        "gemini-3.5-flash-lite", api_key="test-key", client=client
    )

    with recorded_gemini_calls() as calls:
        result = await judge_case(provider, CASE)

    assert result.error is None
    assert models.models == ["gemini-3.5-flash-lite"]
    assert calls[0]["model"] == "gemini-3.5-flash-lite"
    assert summarize_calls(calls)[0].prompt_tokens == 900


class FailingModels:
    def __init__(self):
        self.calls = 0

    async def generate_content(self, **kwargs):
        self.calls += 1
        raise RuntimeError("503 unavailable")


@pytest.mark.asyncio
async def test_judge_model_provider_never_retries_a_failed_call():
    models = FailingModels()
    client = SimpleNamespace(aio=SimpleNamespace(models=models))
    provider = JudgeModelProvider("gemini-3.6-flash", api_key="k", client=client)

    result = await judge_case(provider, CASE)

    assert result.check is None
    assert models.calls == 1


def write_labels(path, *labels):
    path.write_text("".join(item.model_dump_json() + "\n" for item in labels))


def current(case, **answers):
    return label(case.id, recipe_hash=case.recipe_hash, **answers)


def test_dry_run_judges_only_labeled_cases_and_prints_the_scorecard(tmp_path, capsys):
    first, second = load_judge_set()[:2]
    labels = tmp_path / "labels.jsonl"
    write_labels(labels, current(first), current(second, coherent_method=False))

    judge_agreement.main(["--labels", str(labels)])

    out = capsys.readouterr().out
    assert "Meal judge agreement: dry run" in out
    assert "Cases judged 2, labeled 2, judge failures 0" in out
    assert f"coherent_method: {second.id}" in out


def test_dry_run_skips_stale_labels_and_writes_each_answer(tmp_path, capsys):
    first, second = load_judge_set()[:2]
    labels = tmp_path / "labels.jsonl"
    answers = tmp_path / "answers.jsonl"
    write_labels(labels, current(first), label(second.id, recipe_hash="old"))

    judge_agreement.main(["--labels", str(labels), "--answers-out", str(answers)])

    captured = capsys.readouterr()
    assert "Skipping 1 stale labels" in captured.err
    assert "Cases judged 1, labeled 1" in captured.out
    saved = [json.loads(line) for line in answers.read_text().splitlines()]
    assert [row["case_id"] for row in saved] == [first.id]


def test_price_flags_come_together(tmp_path):
    with pytest.raises(SystemExit):
        judge_agreement.main(["--labels", str(tmp_path / "x"), "--price-in", "1"])


def test_dry_run_json_carries_each_criterion_rate(tmp_path, capsys):
    first = load_judge_set()[0]
    labels = tmp_path / "labels.jsonl"
    write_labels(labels, current(first))

    judge_agreement.main(["--labels", str(labels), "--json"])

    report = json.loads(capsys.readouterr().out)
    assert report["criteria"][0]["agreement"] == 1.0
    assert report["model"] == "dry run"


def test_no_labels_means_nothing_is_judged(tmp_path):
    with pytest.raises(SystemExit, match="label some"):
        judge_agreement.main(["--labels", str(tmp_path / "none.jsonl")])
