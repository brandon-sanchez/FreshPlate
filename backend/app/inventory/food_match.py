"""Match a recipe's ingredients to the household's foods."""

from __future__ import annotations

from collections.abc import Sequence

from app.ai.agents.models import RecipeIngredient
from app.inventory.food_facts import FoodLine
from app.inventory.food_names import food_name_key


def match_foods(
    ingredients: Sequence[RecipeIngredient], foods: Sequence[FoodLine]
) -> list[FoodLine | None]:
    """Return the food each ingredient draws on, in ingredient order.

    An ingredient matches a food by its food id, else by its name, compared
    as ``food_name_key`` does. The name finds a food that was deleted and
    added again, because its id changed. An entry is ``None`` for a kitchen
    basic, which has no food id, and for an ingredient that matches no food.
    """
    by_id = {food.id: food for food in foods}
    by_name = {food_name_key(food.name): food for food in foods}
    return [
        None
        if item.inventory_item_id is None
        else by_id.get(item.inventory_item_id) or by_name.get(food_name_key(item.name))
        for item in ingredients
    ]
