"""Read Food.com recipes as sets of foods, and hold some out for testing."""

from __future__ import annotations

import hashlib
import html
import math
from collections import Counter, defaultdict
from collections.abc import Collection, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, NamedTuple

import pyarrow.parquet as parquet

from app.ai.eval.pairing.foods import PREPARED_FOODS, FoodNames, name_words

CUISINES = {
    "Cajun and Creole": ("Cajun", "Creole"),
    "Mexican and Tex-Mex": ("Mexican", "Tex Mex", "Southwestern U.S."),
    "South Asian": ("Indian", "Pakistani", "Nepalese"),
    "East Asian": (
        "Chinese",
        "Japanese",
        "Korean",
        "Cantonese",
        "Szechuan",
        "Hunan",
        "Mongolian",
    ),
    "Southeast Asian": (
        "Thai",
        "Vietnamese",
        "Filipino",
        "Indonesian",
        "Malaysian",
        "Cambodian",
    ),
    "Middle Eastern and North African": (
        "Southwest Asia (middle East)",
        "Lebanese",
        "Turkish",
        "Moroccan",
        "Egyptian",
        "Iraqi",
        "Palestinian",
    ),
    "Greek": ("Greek",),
    "Caribbean and Latin American": (
        "Caribbean",
        "South American",
        "Cuban",
        "Brazilian",
        "Puerto Rican",
        "Peruvian",
        "Colombian",
        "Chilean",
    ),
    "European": ("European", "German", "Scandinavian", "Spanish", "Polish", "Swedish"),
}
"""Food.com keywords and categories of each cuisine, most specific first.

Food.com has no Italian or French tag, so those recipes count as European.
"""

NEAR_DUPLICATE_OVERLAP = 0.75
"""Share of all title words two titles must have in common to be one dish."""

_HOLDOUT_PERCENT = 40
_TUNING_PERCENT = 10
_MIN_RATING = 4.5
_MIN_REVIEWS = 3
_LINKING_WORDS = frozenset("a an and the with over on in of for plus or to".split())
_COLUMNS = (
    "RecipeId",
    "Name",
    "RecipeCategory",
    "Keywords",
    "RecipeIngredientParts",
    "RecipeInstructions",
    "AggregatedRating",
    "ReviewCount",
)


@dataclass(frozen=True, slots=True)
class FoodRecipe:
    """One recipe as the set of foods it uses.

    Attributes:
        id: The Food.com recipe id.
        title: The recipe's title.
        foods: The foods it uses, kitchen basics left out.
        named: Every food its text could name, so any other is truly absent.
        category: Its Food.com category, or "" when it has none.
        cuisine: A key of ``CUISINES``, or None when no tag names one.
        well_rated: Whether enough reviewers rated it highly to test against.
    """

    id: int
    title: str
    foods: frozenset[str]
    named: frozenset[str]
    category: str
    cuisine: str | None
    well_rated: bool


class RecipeSplit(NamedTuple):
    """Recipes to count, to tune on and to test on, with no dish in two parts.

    Attributes:
        counted: Every recipe that isn't in, or a near duplicate of, the rest.
        tuning: Well-rated recipes for choosing settings.
        holdout: Well-rated recipes for the final reading.
    """

    counted: list[FoodRecipe]
    tuning: list[FoodRecipe]
    holdout: list[FoodRecipe]


def read_recipes(path: Path, names: FoodNames) -> list[FoodRecipe]:
    """Return the Food.com recipes in ``path`` with at least two foods.

    Food.com's ingredient lists drop some ingredients, and some foods, such as
    sesame oil, from every list. Foods the title and steps name count too,
    except a prepared food the recipe is probably making: one its title
    names, or any when it lists flour.
    """
    recipes = []
    for row in _rows(path, _COLUMNS):
        title = html.unescape(row["Name"] or "")
        parts = [part for part in row["RecipeIngredientParts"] or () if part]
        steps = [step for step in row["RecipeInstructions"] or () if step]
        text = " . ".join((title, *steps))
        listed = {food for part in parts if (food := names.food(part)) is not None}
        added = names.used(text, parts)
        used = listed | (added - _foods_being_made(title, listed, names))
        foods = frozenset(filter(names.counts, used))
        if len(foods) < 2:
            continue
        category = row["RecipeCategory"] or ""
        rating, reviews = row["AggregatedRating"], row["ReviewCount"]
        recipes.append(
            FoodRecipe(
                id=int(row["RecipeId"]),
                title=title,
                foods=foods,
                named=listed | names.mentioned(" . ".join((text, *parts))),
                category=category,
                cuisine=_cuisine({category, *(row["Keywords"] or ())}),
                well_rated=(rating or 0) >= _MIN_RATING
                and (reviews or 0) >= _MIN_REVIEWS,
            )
        )
    return recipes


def _foods_being_made(
    title: str, listed: Collection[str], names: FoodNames
) -> frozenset[str]:
    if "all-purpose flour" in listed:
        return PREPARED_FOODS
    return PREPARED_FOODS & names.mentioned(title)


def split_recipes(recipes: Sequence[FoodRecipe]) -> RecipeSplit:
    """Hold out well-rated recipes, keeping near-duplicate titles together.

    A hash of the title's words picks each well-rated recipe's part, so one
    title never lands in two. Any other recipe whose title is a near
    duplicate of a tuning or holdout title is dropped, and so is a tuning
    recipe that near-duplicates a holdout title.
    """
    holdout, tuning, rest = [], [], []
    for recipe in recipes:
        bucket = title_bucket(recipe.title, 100) if recipe.well_rated else 100
        if bucket < _HOLDOUT_PERCENT:
            holdout.append(recipe)
        elif bucket < _HOLDOUT_PERCENT + _TUNING_PERCENT:
            tuning.append(recipe)
        else:
            rest.append(recipe)
    tuning = _without_near_duplicates(tuning, holdout)
    return RecipeSplit(
        counted=_without_near_duplicates(rest, [*holdout, *tuning]),
        tuning=tuning,
        holdout=holdout,
    )


def title_bucket(title: str, buckets: int, *, salt: str = "") -> int:
    """Return a stable number below ``buckets``, equal for equal title words.

    Numbers drawn with one ``salt`` are unrelated to those drawn with another.
    """
    text = salt + " ".join(sorted(_title_words(title)))
    return int(hashlib.sha256(text.encode()).hexdigest()[:8], 16) % buckets


def _without_near_duplicates(
    recipes: Sequence[FoodRecipe], held: Sequence[FoodRecipe]
) -> list[FoodRecipe]:
    frequency = Counter(
        word for recipe in (*recipes, *held) for word in _title_words(recipe.title)
    )

    def words_any_near_duplicate_shares(words: frozenset[str]) -> list[str]:
        most_missing = len(words) - math.ceil(NEAR_DUPLICATE_OVERLAP * len(words))
        rarest_first = sorted(words, key=lambda word: (frequency[word], word))
        return rarest_first[: most_missing + 1]

    held_unspaced = {_title_without_spaces(recipe.title) for recipe in held}
    held_by_word: dict[str, set[frozenset[str]]] = defaultdict(set)
    for words in {_title_words(recipe.title) for recipe in held}:
        for word in words_any_near_duplicate_shares(words):
            held_by_word[word].add(words)

    def repeats(words: frozenset[str]) -> bool:
        return any(
            len(words & other) >= NEAR_DUPLICATE_OVERLAP * len(words | other)
            for word in words_any_near_duplicate_shares(words)
            for other in held_by_word.get(word, ())
        )

    return [
        recipe
        for recipe in recipes
        if _title_without_spaces(recipe.title) not in held_unspaced
        and not repeats(_title_words(recipe.title))
    ]


def _title_without_spaces(title: str) -> str:
    return "".join(name_words(title))


def _title_words(title: str) -> frozenset[str]:
    return frozenset(name_words(title)) - _LINKING_WORDS


def _cuisine(tags: Collection[str]) -> str | None:
    for cuisine, keywords in CUISINES.items():
        if not tags.isdisjoint(keywords):
            return cuisine
    return None


def _rows(path: Path, columns: Sequence[str]) -> Iterator[dict[str, Any]]:
    with parquet.ParquetFile(path) as file:
        for batch in file.iter_batches(batch_size=20_000, columns=list(columns)):
            yield from batch.to_pylist()
