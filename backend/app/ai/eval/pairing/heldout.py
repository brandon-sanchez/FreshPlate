"""Test the pairing measure on recipes it never counted."""

from __future__ import annotations

import random
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import NamedTuple

from app.ai.eval.pairing.foods import FoodNames
from app.ai.eval.pairing.recipes import FoodRecipe, title_bucket
from app.ai.eval.pairing.scores import PairCounts

DECOYS = 9
"""Wrong foods per question, so the true partner is 1 of 10."""

_MAX_RARITY_RATIO = 4
_BLOCKS = 400
_RESAMPLES = 2_000


@dataclass(frozen=True, slots=True)
class Question:
    """One held-out recipe's test: which of ten foods goes with ``anchor``?

    Attributes:
        recipe: The recipe the question comes from.
        anchor: A food the recipe uses.
        partner: Another food the recipe uses, the right answer.
        decoys: Foods of the partner's group that the recipe never names.
    """

    recipe: FoodRecipe
    anchor: str
    partner: str
    decoys: tuple[str, ...]


class Estimate(NamedTuple):
    """A mean over questions with its 95% bootstrap interval."""

    mean: float
    low: float
    high: float
    questions: int


Scorer = Callable[[Question, str], float]
"""Rates one candidate food for a question. Higher means a better partner."""


def ask_questions(
    recipes: Iterable[FoodRecipe],
    counts: PairCounts,
    names: FoodNames,
    *,
    seed: int = 0,
) -> list[Question]:
    """Return one question per recipe that has enough fair decoys.

    Each question draws an ordered pair of the recipe's foods at random. The
    decoys are the group-mates closest to the partner in recipe count, four
    or five on each side, so picking the most popular food scores no better
    than chance. A partner without five group-mates on each side, all within
    four times its count, can't be tested, so onion and other very common
    foods never are, and those recipes are skipped.
    """
    questions = []
    for recipe in recipes:
        rng = random.Random(f"{seed}:{recipe.id}")
        anchor, partner = rng.sample(sorted(recipe.foods), 2)
        above = DECOYS // 2 + rng.randrange(2)
        decoys = _decoys(recipe, partner, counts, names, above=above)
        if decoys is not None:
            questions.append(Question(recipe, anchor, partner, decoys))
    return questions


def _decoys(
    recipe: FoodRecipe,
    partner: str,
    counts: PairCounts,
    names: FoodNames,
    *,
    above: int,
) -> tuple[str, ...] | None:
    count = counts.foods[partner]
    rivals = [
        (counts.foods[food], food)
        for food, group in names.groups.items()
        if group == names.groups[partner] and food not in recipe.named
    ]
    commoner = sorted(r for r in rivals if count < r[0] <= count * _MAX_RARITY_RATIO)
    rarer = sorted(
        (r for r in rivals if count / _MAX_RARITY_RATIO <= r[0] <= count), reverse=True
    )
    needed_per_side = DECOYS // 2 + 1
    if min(len(commoner), len(rarer)) < needed_per_side:
        return None
    chosen = commoner[:above] + rarer[: DECOYS - above]
    return tuple(food for _, food in chosen)


def auc(question: Question, scorer: Scorer) -> float:
    """Return the share of decoys the true partner outranks, ties as half."""
    true = scorer(question, question.partner)
    rivals = [scorer(question, food) for food in question.decoys]
    return sum((true > other) + (true == other) / 2 for other in rivals) / len(rivals)


def hit_at_one(question: Question, scorer: Scorer) -> float:
    """Return the chance that picking the top score picks the true partner.

    1 when it beats every decoy, 0 when a decoy beats it, and an even share
    when it ties for first.
    """
    true = scorer(question, question.partner)
    rivals = [scorer(question, food) for food in question.decoys]
    return 0.0 if max(rivals) > true else 1 / (1 + rivals.count(true))


def estimate(
    questions: Sequence[Question], values: Sequence[float], *, seed: int = 0
) -> Estimate:
    """Return the mean of ``values``, one per question, with its interval.

    The bootstrap resamples blocks of questions. Recipes with the same title
    words share a block, so repeated dishes don't make the interval too
    narrow. For a paired comparison, pass the differences as ``values``.

    Raises:
        ValueError: When there are no questions.
    """
    if not questions:
        raise ValueError("no questions to estimate from")
    totals: dict[int, list[float]] = {}
    for question, value in zip(questions, values, strict=True):
        block = totals.setdefault(
            title_bucket(question.recipe.title, _BLOCKS, salt="block"), [0, 0]
        )
        block[0] += value
        block[1] += 1
    blocks = list(totals.values())
    rng = random.Random(seed)
    means = []
    for _ in range(_RESAMPLES):
        drawn = rng.choices(blocks, k=len(blocks))
        means.append(sum(b[0] for b in drawn) / sum(b[1] for b in drawn))
    means.sort()
    return Estimate(
        mean=sum(values) / len(values),
        low=means[int(0.025 * _RESAMPLES)],
        high=means[int(0.975 * _RESAMPLES) - 1],
        questions=len(questions),
    )
