"""Decide whether a saved recipe can be cooked again with the current stock."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from decimal import Decimal
from uuid import UUID

from app.ai.agents.models import RecipeIngredient
from app.inventory.cook_plan import CookLine, FoodStock, plan_cook
from app.inventory.food_facts import FoodLine
from app.inventory.food_names import food_name_key
from app.models.cook import CookReadinessData, ReadinessFood


def assess_readiness(
    ingredients: Sequence[RecipeIngredient],
    foods: Sequence[FoodLine],
    last_confirmed: Mapping[str, Decimal],
) -> CookReadinessData:
    """Compare what a saved recipe needs with the household's stock.

    Each tracked ingredient matches a food in stock by its food id, else by
    its name, compared as ``food_name_key`` does. A food needs the amount the
    last cook of this recipe confirmed for it, else the recipe's amounts
    converted into the food's stock base. Kitchen basics are left out.

    Args:
        ingredients: The saved recipe's ingredients, in recipe order.
        foods: The household's foods with unexpired stock.
        last_confirmed: The last cook's confirmed amount per food id, in the
            food's stock base. Empty when the recipe was never cooked.

    Returns:
        One entry per food the recipe uses, and ``ready`` when all of them
        are covered.
    """
    by_id = {food.id: food for food in foods}
    by_name = {food_name_key(food.name): food for food in foods}
    matched: dict[str, list[int]] = {}
    unmatched: dict[str, list[int]] = {}
    for index, item in enumerate(ingredients):
        if item.inventory_item_id is None:
            continue
        food = by_id.get(item.inventory_item_id) or by_name.get(
            food_name_key(item.name)
        )
        if food is None:
            unmatched.setdefault(food_name_key(item.name), []).append(index)
        else:
            matched.setdefault(food.id, []).append(index)

    estimates = _recipe_draws_by_food(ingredients, matched, by_id)
    entries = [
        _matched(by_id[food_id], lines, last_confirmed.get(food_id, estimates[food_id]))
        for food_id, lines in matched.items()
    ] + [
        ReadinessFood(
            food_id=None,
            name=ingredients[lines[0]].name,
            lines=lines,
            state="missing",
            available=0,
            needed=None,
            unit=None,
        )
        for lines in unmatched.values()
    ]
    entries.sort(key=lambda entry: entry.lines[0])
    return CookReadinessData(
        ready=all(entry.state == "ready" for entry in entries), foods=entries
    )


def _recipe_draws_by_food(
    ingredients: Sequence[RecipeIngredient],
    matched: Mapping[str, list[int]],
    by_id: Mapping[str, FoodLine],
) -> dict[str, Decimal]:
    lines = [
        CookLine(
            UUID(food_id),
            max(Decimal(str(ingredients[index].use_amount or 0)), Decimal(0)),
            ingredients[index].unit,
        )
        for food_id, indexes in matched.items()
        for index in indexes
    ]
    plan = plan_cook(
        lines,
        {
            UUID(food_id): FoodStock(
                by_id[food_id].facts, Decimal(str(by_id[food_id].available))
            )
            for food_id in matched
        },
    )
    return {str(food.food_id): food.draw for food in plan.foods}


def _matched(food: FoodLine, lines: list[int], needed: Decimal) -> ReadinessFood:
    available = Decimal(str(food.available))
    return ReadinessFood(
        food_id=food.id,
        name=food.name,
        lines=lines,
        state="ready" if available >= needed else "low",
        available=food.available,
        needed=float(needed),
        unit=food.stock_unit,
    )
