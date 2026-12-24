"""Measure which foods cooks combine, and test the measure on held-out recipes.

Usage:
    cd backend
    venv/bin/python -m scripts.measure_food_pairing
    venv/bin/python -m scripts.measure_food_pairing --pair salmon "greek yogurt"

The script reads the Food.com recipes that ``scripts.load_recipe_corpus``
downloads, by default from ``backend/.local/recipe-corpus``. It makes no
network or database call, writes nothing, and takes about 90 seconds and 1.5 GB
of memory. It prints how often the true partner of a food outranks equally
common foods of its group, for the measure and for two baselines.

It tests on the tuning recipes unless ``--holdout`` is given. Read the holdout
only once the settings are final, because a setting chosen by looking at it
makes its result meaningless.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from collections.abc import Sequence
from pathlib import Path

from app.ai.eval.pairing.foods import FoodNames, load_food_names
from app.ai.eval.pairing.heldout import (
    Question,
    Scorer,
    ask_questions,
    auc,
    estimate,
    hit_at_one,
)
from app.ai.eval.pairing.recipes import (
    CUISINES,
    FoodRecipe,
    read_recipes,
    split_recipes,
)
from app.ai.eval.pairing.scores import PairingMeasure, PairScore
from app.inventory.usda_profiles import read_catalog

_BACKEND = Path(__file__).resolve().parents[1]
_CHANCE_SCORE = 0.0
_DEFAULT_SOURCE = _BACKEND / ".local/recipe-corpus/recipes.parquet"
_CATALOG = _BACKEND / "scripts/data/food_profile_catalog.csv"
_PARTNERS_SHOWN = 10


def main(argv: Sequence[str] | None = None) -> int:
    """Print the held-out test, or one pair's score with ``--pair``.

    Returns:
        0 on success, 1 when no recipe in the source can be tested.

    Raises:
        SystemExit: With status 2, when the source is missing or ``--pair``
            doesn't name two different foods the measure counts.
    """
    parser = _parser()
    args = parser.parse_args(argv)
    if not args.source.is_file():
        parser.error(f"no recipes at {args.source}")
    names = load_food_names(read_catalog(_CATALOG))
    pair = [names.food(name) for name in args.pair or ()]
    for name, food in zip(args.pair or (), pair, strict=True):
        if food is None or not names.counts(food):
            parser.error(f"the measure doesn't count {name}")
    if len(set(pair)) == 1:
        parser.error(f"both names mean {pair[0]}")
    split = split_recipes(read_recipes(args.source, names))
    measure = PairingMeasure(split.counted)
    if pair:
        _print_pair(measure, names, *pair)
        return 0
    tested = split.holdout if args.holdout else split.tuning
    print(
        f"{len(split.counted):,} recipes counted, {len(tested):,} "
        f"{'holdout' if args.holdout else 'tuning'} recipes to test on"
    )
    questions = ask_questions(tested, measure.overall, names)
    if not questions:
        print("No recipe has enough foods and decoys to test")
        return 1
    _print_test(measure, split.counted, questions)
    return 0


def _print_pair(
    measure: PairingMeasure, names: FoodNames, first: str, second: str
) -> None:
    print(f"{first} + {second}: {_describe(measure.score(first, second))}")
    for cuisine in CUISINES:
        print(f"  {cuisine}: {_describe(measure.score(first, second, cuisine))}")
    others = [food for food in names.groups if names.counts(food)]
    for food in (first, second):
        print(f"Best partners of {food}:")
        for partner, score in measure.best_partners(food, others)[:_PARTNERS_SHOWN]:
            print(f"  {partner}: {_describe(score)}")


def _describe(pair: PairScore) -> str:
    score = "not enough data" if pair.score is None else f"{pair.score:+.2f}"
    return (
        f"{score} ({pair.together:,} recipes together, {pair.expected:,.1f} by "
        f"chance, {pair.first_count:,} and {pair.second_count:,} in all)"
    )


def _print_test(
    measure: PairingMeasure,
    counted: Sequence[FoodRecipe],
    questions: Sequence[Question],
) -> None:
    by_category: dict[str, Counter[str]] = defaultdict(Counter)
    for recipe in counted:
        by_category[recipe.category].update(recipe.foods)

    def pair_score(question: Question, food: str) -> float:
        score = measure.score(question.anchor, food).score
        return _CHANCE_SCORE if score is None else score

    def cuisine_score(question: Question, food: str) -> float:
        own = measure.score(question.anchor, food, question.recipe.cuisine).score
        return pair_score(question, food) if own is None else own

    def popularity(question: Question, food: str) -> float:
        return measure.overall.foods[food]

    def category_popularity(question: Question, food: str) -> float:
        return by_category[question.recipe.category][food]

    _print_row("pair score", questions, pair_score)
    _print_row("baseline: popularity", questions, popularity)
    _print_row("baseline: recipe category", questions, category_popularity)
    _print_gain("pair score minus popularity", questions, pair_score, popularity)
    _print_gain("pair score minus category", questions, pair_score, category_popularity)
    for cuisine in (None, *CUISINES):
        part = [q for q in questions if q.recipe.cuisine == cuisine]
        if part:
            _print_row(f"{cuisine or 'no cuisine tag'}: overall", part, pair_score)
            _print_row(f"{cuisine or 'no cuisine tag'}: own", part, cuisine_score)


def _print_row(label: str, questions: Sequence[Question], scorer: Scorer) -> None:
    area = estimate(questions, [auc(q, scorer) for q in questions])
    hits = estimate(questions, [hit_at_one(q, scorer) for q in questions])
    print(
        f"{label:46} AUC {area.mean:.3f} [{area.low:.3f}, {area.high:.3f}]  "
        f"hit at 1 of 10 {hits.mean:.3f} [{hits.low:.3f}, {hits.high:.3f}]  "
        f"n={area.questions:,}"
    )


def _print_gain(
    label: str, questions: Sequence[Question], scorer: Scorer, baseline: Scorer
) -> None:
    gain = estimate(questions, [auc(q, scorer) - auc(q, baseline) for q in questions])
    print(f"{label:46} AUC {gain.mean:+.3f} [{gain.low:+.3f}, {gain.high:+.3f}]")


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Measure which foods cooks combine, from the Food.com recipes."
    )
    parser.add_argument(
        "--source", type=Path, default=_DEFAULT_SOURCE, help="recipes.parquet"
    )
    parser.add_argument(
        "--pair", nargs=2, metavar="FOOD", help="print one pair's score and stop"
    )
    parser.add_argument(
        "--holdout",
        action="store_true",
        help="test on the holdout instead of the tuning recipes",
    )
    return parser


if __name__ == "__main__":
    raise SystemExit(main())
