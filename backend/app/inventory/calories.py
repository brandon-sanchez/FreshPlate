"""Count the calories in one cook from the amounts each of its lines used.

A cook event's ``lines`` record, per recipe ingredient, the food it drew from
and how much of the food's stock it took. This module weighs each line with
the unit converter's facts and multiplies by the food profile's calories per
100 g. Calories come from USDA when the profile has them and from a
language-model estimate otherwise, and the result names the foods each kind
covered. A food with no calories, or a line whose amount cannot be weighed,
is named as not counted rather than guessed.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from app.inventory.food_facts import food_facts_from_row
from app.inventory.units import AskAtCook, FoodFacts, Small, stock_grams, to_stock

_HUNDRED_GRAMS = Decimal(100)


@dataclass(frozen=True)
class CookCalories:
    """The calories of one cook, and the foods they do and don't cover.

    Attributes:
        kcal: Kilocalories of the counted lines, unrounded. Always an
            approximation: weights and calories are typical values.
        estimated_foods: Names of counted foods whose calories are a
            language-model estimate, in recipe order.
        uncounted_foods: Names of foods left out of ``kcal``, in recipe
            order: their profile has no calories, or a line's amount could
            not be weighed (an unanswered amount question, a missing density
            or item weight). A food with two lines may be in both lists.
    """

    kcal: Decimal
    estimated_foods: tuple[str, ...] = ()
    uncounted_foods: tuple[str, ...] = ()


def cook_calories(
    lines: Sequence[Mapping[str, Any]], facts: Mapping[str, Mapping[str, Any]]
) -> CookCalories:
    """Return a cook's calories from its event lines and its foods' facts.

    A drawn or answered line counts what the cook used: its draws plus its
    shortfall, the part stock did not cover. A seasoning-sized (``small``)
    line was never drawn, so it counts its recipe amount. A line that weighs
    0 g, such as "to taste", counts nothing and names no food. Each food is
    named at most once in each result list.

    Args:
        lines: ``cook_events.lines`` entries, as ``cook_recipe_v2`` stores
            them.
        facts: ``public.food_facts`` rows by food id, covering each line's
            ``food_id``. A food missing here is not counted, named by the
            line's ingredient.

    Returns:
        The cook's calories. A cook with no lines has zero.

    Raises:
        KeyError: When a line or a facts row lacks a needed field.
        ValueError: When a facts row holds an invalid fact.
    """
    kcal = Decimal(0)
    estimated: dict[str, None] = {}
    uncounted: dict[str, None] = {}
    for line in lines:
        row = facts.get(line["food_id"])
        if row is None:
            uncounted[line["ingredient"]] = None
            continue
        grams = _line_grams(line, food_facts_from_row(row))
        if grams == 0:
            continue
        per_100g = row["profile_kcal_per_100g"]
        if grams is None or per_100g is None:
            uncounted[row["name"]] = None
            continue
        kcal += grams * Decimal(str(per_100g)) / _HUNDRED_GRAMS
        if row["profile_kcal_estimated"]:
            estimated[row["name"]] = None
    return CookCalories(
        kcal=kcal,
        estimated_foods=tuple(estimated),
        uncounted_foods=tuple(uncounted),
    )


def _line_grams(line: Mapping[str, Any], food: FoodFacts) -> Decimal | None:
    if line["mode"] == "small":
        return _small_grams(line, food)
    if line["stock_amount"] is None:
        return None
    used = sum(
        (Decimal(str(draw["amount"])) for draw in line["draws"]),
        Decimal(str(line["shortfall"])),
    )
    weighed = stock_grams(used, food)
    return None if isinstance(weighed, AskAtCook) else weighed.amount


def _small_grams(line: Mapping[str, Any], food: FoodFacts) -> Decimal | None:
    small = to_stock(Decimal(str(line["recipe_amount"])), line["recipe_unit"], food)
    if not isinstance(small, Small):
        return None
    if small.amount == 0:
        return small.amount
    measured = FoodFacts(
        stock_base=small.unit, g_per_ml=food.g_per_ml, profile=food.profile
    )
    weighed = stock_grams(small.amount, measured)
    return None if isinstance(weighed, AskAtCook) else weighed.amount
