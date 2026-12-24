"""Map free-text ingredient names to the foods the pairing measure counts."""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple

import yaml

from app.inventory.food_names import food_name_key
from app.inventory.usda_profiles import CatalogEntry

VOCABULARY_PATH = Path(__file__).with_name("foods.yaml")
UNCOUNTED_GROUPS = frozenset({"basic", "not food"})
"""Groups that never count as a pairing: what every kitchen has, and phrases
such as "tea towel" that contain a food's name but aren't that food."""

PREPARED_FOODS = frozenset(
    {
        "alfredo sauce",
        "barbecue sauce",
        "beef broth",
        "bread",
        "bun",
        "chicken broth",
        "crackers",
        "egg noodles",
        "flour tortilla",
        "gnocchi",
        "ice cream",
        "italian dressing",
        "jam",
        "lemonade",
        "mayonnaise",
        "pesto",
        "pickles",
        "pie crust",
        "pita",
        "pizza dough",
        "ranch dressing",
        "salsa",
        "tomato sauce",
        "vegetable broth",
    }
)
"""Foods that a recipe may be making, so naming one doesn't mean using it."""

_WORD = re.compile(r"[^\W_]+(?:%)?")
_IRREGULAR = {
    "leaves": "leaf",
    **dict.fromkeys(
        ("chile", "chiles", "chilies", "chilis", "chilli", "chillies", "chillis"),
        "chili",
    ),
}
_OFTEN_NOT_FOOD_IN_PROSE = frozenset(
    "biscuit bun clove cream date green ice jelly roast roll stock stuffing".split()
)


class _Match(NamedTuple):
    length: int
    start: int
    food: str


class FoodNames:
    """Finds foods in ingredient names, recipe titles and recipe steps.

    A name matches the longest food name inside it, word by word with plurals
    folded, so "boneless chicken breast halves" is chicken and "peanut
    butter" isn't butter. Between names of one length the last wins, because
    English puts the food last: "butter lettuce" is lettuce. An uncounted name
    is the match only when nothing else is.

    Forms that pair alike share one food, such as fresh and dried dill.

    Attributes:
        groups: Each food's group, such as "seafood" for salmon. Foods in one
            group can plausibly stand in for each other.
    """

    def __init__(
        self,
        vocabulary: Mapping[str, Mapping[str, Iterable[str]]],
        catalog: Iterable[CatalogEntry] = (),
    ) -> None:
        """Index ``vocabulary``, plus the aliases of the profiles it names.

        Raises:
            ValueError: When one name belongs to two foods.
        """
        self.groups: dict[str, str] = {}
        self._food_by_words: dict[tuple[str, ...], str] = {}
        for group, foods in vocabulary.items():
            for food, names in foods.items():
                self.groups[food] = group
                for name in (food, *names):
                    words = name_words(name)
                    if self._food_by_words.setdefault(words, food) != food:
                        raise ValueError(f"{name!r} names two foods")
        for entry in catalog:
            food = self._food_by_words.get(name_words(entry.profile_key))
            if food is not None:
                for alias in entry.aliases:
                    self._food_by_words.setdefault(name_words(alias), food)
        self._longest_from: dict[str, int] = {}
        for first, *rest in self._food_by_words:
            length = 1 + len(rest)
            self._longest_from[first] = max(length, self._longest_from.get(first, 0))
        self._food_by_name: dict[str, str | None] = {}

    def food(self, name: str) -> str | None:
        """Return the food an ingredient ``name`` means, or None if unknown."""
        if name not in self._food_by_name:
            best = max(
                self._matches(name_words(name)),
                key=lambda match: (self.counts(match.food), match.length, match.start),
                default=None,
            )
            self._food_by_name[name] = best.food if best else None
        return self._food_by_name[name]

    def mentioned(self, text: str) -> frozenset[str]:
        """Return every food ``text`` could name, such as a title or steps."""
        return frozenset(match.food for match in self._matches(name_words(text)))

    def used(self, text: str, listed: Iterable[str]) -> frozenset[str]:
        """Return the foods ``text`` adds to the ``listed`` ingredient names.

        A single word counts only when it names a food and nothing else, and
        no listed name has it. "Cheese" in the steps is the listed cheddar
        cheese, and "cream" may be a verb.
        """
        skipped = _OFTEN_NOT_FOOD_IN_PROSE.union(*map(name_words, listed))
        words = name_words(text)
        return frozenset(
            match.food
            for match in self._matches(words)
            if match.length > 1 or words[match.start] not in skipped
        )

    def counts(self, food: str) -> bool:
        """Return whether ``food`` can be half of a pairing, unlike salt."""
        return self.groups[food] not in UNCOUNTED_GROUPS

    def _matches(self, words: tuple[str, ...]) -> list[_Match]:
        found = [
            _Match(length, start, food)
            for start, word in enumerate(words)
            for length in range(1, self._longest_from.get(word, 0) + 1)
            if (food := self._food_by_words.get(words[start : start + length]))
            and start + length <= len(words)
        ]
        found.sort(reverse=True)
        kept: list[_Match] = []
        taken: set[int] = set()
        for match in found:
            span = range(match.start, match.start + match.length)
            if taken.isdisjoint(span):
                taken.update(span)
                kept.append(match)
        return kept


def load_food_names(
    catalog: Iterable[CatalogEntry], path: Path = VOCABULARY_PATH
) -> FoodNames:
    """Return the food names in ``path`` joined with the profile catalog's."""
    return FoodNames(yaml.safe_load(path.read_text(encoding="utf-8")), catalog)


def name_words(text: str) -> tuple[str, ...]:
    """Return the words of ``text`` in lower case, each in the singular."""
    return tuple(map(_singular, _WORD.findall(food_name_key(text).replace("'", ""))))


@lru_cache(maxsize=None)
def _singular(word: str) -> str:
    if word in _IRREGULAR:
        return _IRREGULAR[word]
    if len(word) <= 3 or word.endswith(("ss", "us")):
        return word
    if word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith(("oes", "shes", "ches")):
        return word[:-2]
    return word.removesuffix("s")
