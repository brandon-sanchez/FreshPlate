"""Score how much more often two foods share a recipe than chance predicts."""

from __future__ import annotations

import math
from collections import Counter, defaultdict
from collections.abc import Iterable
from itertools import combinations
from typing import NamedTuple

from app.ai.eval.pairing.recipes import FoodRecipe

PRIOR_RECIPES = 10.0
"""How many recipes' worth of "no better than chance" every pair starts with."""

MIN_TOGETHER = 5
"""Fewest shared recipes that give a pair a score."""


class PairScore(NamedTuple):
    """How two foods' shared recipes compare with chance.

    Attributes:
        score: Log base 2 of observed over expected, pulled toward zero for
            rare foods. 0 is chance, 1 is twice as often, -1 is half as often.
            None means not enough data: fewer than ``MIN_TOGETHER`` recipes
            use both, which doesn't show that the foods clash.
        together: Recipes that use both foods.
        expected: Recipes that would use both if foods were mixed at random.
        first_count: Recipes that use the first food.
        second_count: Recipes that use the second food.
    """

    score: float | None
    together: int
    expected: float
    first_count: int
    second_count: int


class PairCounts:
    """How many recipes use each food and each pair of foods.

    Attributes:
        recipes: How many recipes were counted.
        foods: Recipes per food.
        pairs: Recipes per pair, keyed by the two names in sorted order.
    """

    def __init__(self, recipes: Iterable[FoodRecipe]) -> None:
        """Count every food and pair of foods in ``recipes``."""
        self.recipes = 0
        self.foods: Counter[str] = Counter()
        self.pairs: Counter[tuple[str, str]] = Counter()
        for recipe in recipes:
            self.recipes += 1
            self.foods.update(recipe.foods)
            self.pairs.update(combinations(sorted(recipe.foods), 2))

    def together(self, first: str, second: str) -> int:
        """Return how many recipes use both foods."""
        return self.pairs[(first, second) if first < second else (second, first)]

    def expected(self, first: str, second: str) -> float:
        """Return how many recipes would use both foods by chance."""
        return self.foods[first] * self.foods[second] / max(self.recipes, 1)


class PairingMeasure:
    """Scores food pairs over all recipes or within one cuisine.

    A cuisine's score starts from the overall score instead of from chance,
    so with few recipes it stays close to the overall one. The cuisine's own
    recipes must reach ``MIN_TOGETHER``, or the pair has no score there.
    """

    def __init__(
        self, recipes: Iterable[FoodRecipe], *, prior: float = PRIOR_RECIPES
    ) -> None:
        """Count ``recipes``; ``prior`` is the pull toward the starting score."""
        by_cuisine: dict[str, list[FoodRecipe]] = defaultdict(list)
        recipes = list(recipes)
        for recipe in recipes:
            if recipe.cuisine is not None:
                by_cuisine[recipe.cuisine].append(recipe)
        self.overall = PairCounts(recipes)
        self._cuisines = {name: PairCounts(part) for name, part in by_cuisine.items()}
        self._prior = prior

    def score(self, first: str, second: str, cuisine: str | None = None) -> PairScore:
        """Return the pair's score, within ``cuisine`` when one is given."""
        ratio = self._ratio(self.overall, first, second, start=1.0)
        counts = self.overall
        if cuisine is not None:
            counts = self._cuisines.get(cuisine, PairCounts(()))
            ratio = self._ratio(counts, first, second, start=ratio)
        together = counts.together(first, second)
        return PairScore(
            score=math.log2(ratio) if together >= MIN_TOGETHER else None,
            together=together,
            expected=counts.expected(first, second),
            first_count=counts.foods[first],
            second_count=counts.foods[second],
        )

    def best_partners(
        self, food: str, among: Iterable[str], cuisine: str | None = None
    ) -> list[tuple[str, PairScore]]:
        """Return the foods in ``among`` that have a score, best first."""
        scored = (
            (other, self.score(food, other, cuisine))
            for other in among
            if other != food
        )
        return sorted(
            (item for item in scored if item[1].score is not None),
            key=lambda item: (-item[1].score, item[0]),
        )

    def _ratio(
        self, counts: PairCounts, first: str, second: str, *, start: float
    ) -> float:
        return (counts.together(first, second) + self._prior * start) / (
            counts.expected(first, second) + self._prior
        )
