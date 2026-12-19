"""Run the meal judge over the labeled judge set and report its agreement.

Usage:
    cd backend
    venv/bin/python -m scripts.judge_agreement                  # dry run, free
    venv/bin/python -m scripts.judge_agreement --live           # billed
    venv/bin/python -m scripts.judge_agreement --live \\
        --model gemini-3.5-flash-lite --thinking minimal        # billed

A dry run answers every case with an all-yes checklist, so it needs no keys
and checks the harness, not the judge. A live run makes one Gemini call per
labeled case, with no retries, and prints agreement per checklist answer,
latency and cost. Only cases with a current label are judged unless ``--all``
is passed. Nothing is uploaded to LangSmith.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import get_args

from app.ai.agents.meal_quality import MealCheck
from app.ai.eval.agreement import (
    JUDGE_PRICES,
    JudgeAnswer,
    JudgeModelProvider,
    ModelPrice,
    agreement_report,
    judge_cases,
)
from app.ai.eval.judge_set import (
    JUDGE_LABELS_PATH,
    JUDGE_SET_PATH,
    current_labels,
    load_judge_set,
    load_labels,
)
from app.ai.eval.usage import recorded_gemini_calls, summarize_calls
from app.ai.llm.protocol import ThinkingLevel
from app.ai.llm.providers import DEFAULT_GEMINI_MODEL, FakeProvider
from app.ai.prompts.loader import load_prompt
from app.core.config import settings

_DRY_RUN_CHECK = MealCheck(
    main_component="Dry run",
    dish_reasoning="Dry run",
    named_dish_reasoning="Dry run",
    portion_reasoning="Dry run",
    unlisted_foods=[],
    names_a_dish=False,
    is_named_dish=True,
    is_requested_dish=True,
    realistic_portions=True,
    coherent_method=True,
).model_dump()


def _at_least_one(text: str) -> int:
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("must be at least 1")
    return value


def main(argv: Sequence[str] | None = None) -> None:
    """Judge the set, print the agreement report, and optionally save answers."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--live", action="store_true", help="call Gemini (billed)")
    parser.add_argument("--model", default=DEFAULT_GEMINI_MODEL)
    parser.add_argument(
        "--thinking",
        choices=get_args(ThinkingLevel),
        help="override the judge prompt's thinking level",
    )
    parser.add_argument("--all", action="store_true", help="judge unlabeled cases too")
    parser.add_argument(
        "--limit", type=_at_least_one, help="judge at most this many cases"
    )
    parser.add_argument("--concurrency", type=_at_least_one, default=4)
    parser.add_argument("--price-in", type=float, help="USD per 1M input tokens")
    parser.add_argument("--price-out", type=float, help="USD per 1M output tokens")
    parser.add_argument("--cases", type=Path, default=JUDGE_SET_PATH)
    parser.add_argument("--labels", type=Path, default=JUDGE_LABELS_PATH)
    parser.add_argument(
        "--answers-out",
        type=Path,
        help="write each judge answer here as JSON Lines, as it arrives",
    )
    parser.add_argument("--json", action="store_true", help="print JSON")
    args = parser.parse_args(argv)
    if (args.price_in is None) != (args.price_out is None):
        parser.error("pass --price-in and --price-out together")

    all_cases = load_judge_set(args.cases)
    labels, stale = current_labels(all_cases, load_labels(args.labels))
    if stale:
        print(
            f"Skipping {len(stale)} stale labels; relabel them with "
            "scripts.label_judge_set.",
            file=sys.stderr,
        )
    cases = [case for case in all_cases if args.all or case.id in labels]
    cases = cases[: args.limit] if args.limit is not None else cases
    if not cases:
        sys.exit("No cases to judge: label some with scripts.label_judge_set first.")
    if args.live and not settings.gemini_api_key:
        sys.exit("A live run needs GEMINI_API_KEY in backend/.env.")

    prompt = load_prompt("assess_meals")
    if args.thinking:
        prompt = prompt.model_copy(update={"thinking": args.thinking})
    if args.price_in is not None:
        price: ModelPrice | None = ModelPrice(
            input=args.price_in, output=args.price_out
        )
    else:
        price = JUDGE_PRICES.get(args.model)

    if args.live:
        provider = JudgeModelProvider(args.model)
        model = args.model
    else:
        provider = FakeProvider([_DRY_RUN_CHECK] * len(cases))
        model = "dry run"
        price = None
    out = args.answers_out.open("w") if args.answers_out else None

    def keep(answer: JudgeAnswer) -> None:
        if out is not None:
            out.write(answer.model_dump_json() + "\n")
            out.flush()

    try:
        with recorded_gemini_calls() as calls:
            answers = asyncio.run(
                judge_cases(
                    provider,
                    cases,
                    prompt=prompt,
                    concurrency=args.concurrency,
                    on_answer=keep,
                )
            )
    finally:
        if out is not None:
            out.close()
    report = agreement_report(
        model, answers, labels, usage=summarize_calls(calls), price=price
    )
    print(report.model_dump_json(indent=2) if args.json else report.render())


if __name__ == "__main__":
    main()
