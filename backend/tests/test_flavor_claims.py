"""A recipe's text names only the seasonings its ingredients supply."""

from __future__ import annotations

from typing import Any

import pytest

from app.ai.agents.flavor_claims import unlisted_flavors
from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.models import Recipe
from app.ai.agents.nodes import analyze_inventory, check_quality

BASICS = KitchenBasics(("Salt", "Black pepper", "Olive oil"))
CHICKPEAS = {
    "id": "chickpeas",
    "name": "Chickpeas",
    "available": 2,
    "stock_base": "each",
    "each_label": "can",
}


def _recipe(headnote: str, *extra: str, title: str = "Chickpea Curry") -> Recipe:
    names = ("Salt", "Black pepper", "Olive oil", *extra)
    return Recipe.model_validate(
        {
            "title": title,
            "headnote": headnote,
            "cook_time_minutes": 20,
            "servings": 2,
            "ingredients": [
                {
                    "name": "Chickpeas",
                    "inventory_item_id": "chickpeas",
                    "use_amount": 1,
                    "unit": "can",
                },
                *(
                    {
                        "name": name,
                        "inventory_item_id": None,
                        "use_amount": 1,
                        "unit": "tsp",
                    }
                    for name in names
                ),
            ],
            "steps": ["Simmer the chickpeas\nSimmer for 10 minutes."],
        }
    )


def _check(recipe: Recipe) -> dict[str, Any]:
    state = analyze_inventory({"kitchen_basics": BASICS, "inventory": [CHICKPEAS]})
    return check_quality({**state, "generated_recipes": [recipe]})


def test_a_headnote_promising_spices_salt_and_pepper_cannot_back_is_rejected():
    recipe = _recipe(
        "Toasting the warm spices in hot olive oil unlocks their aromas.",
        title="South Asian Spiced Chickpea Curry",
    )

    result = _check(recipe)

    assert result["valid_recipes"] == []
    assert (
        "the text names spices, which no ingredient supplies"
        in (result["quality_feedback"])
    )


def test_a_headnote_whose_spices_are_listed_passes():
    recipe = _recipe("Toasting the cumin and spices wakes them up.", "Ground cumin")

    assert _check(recipe)["valid_recipes"] == [recipe]


@pytest.mark.parametrize(
    ("headnote", "extra", "unlisted"),
    [
        ("Smoky paprika and garlic warm the sauce.", (), ["paprika", "garlic"]),
        ("Finished with fresh herbs.", (), ["herbs"]),
        ("Finished with fresh herbs.", ("Parsley",), []),
        ("Tossed in basil pesto.", ("Pesto",), []),
        ("No garlic needed; the chickpeas carry it.", (), []),
        ("Seasoned simply with salt and black pepper.", (), []),
        ("A spicy pan of chickpeas.", ("Chili flakes",), []),
        ("A spicy pan of chickpeas.", (), []),
        ("Herby and bright.", ("Basil",), []),
        ("Fresh herbs to finish.", ("Chives",), []),
        ("Toasted coriander.", ("Cilantro",), []),
        ("A garlic-free sauce.", (), []),
        ("Sage brown butter.", ("Italian sausage",), ["sage"]),
        ("Warm spices.", ("Mozzarella",), ["spices"]),
    ],
)
def test_unlisted_flavors(headnote: str, extra: tuple[str, ...], unlisted: list[str]):
    assert unlisted_flavors(_recipe(headnote, *extra)) == unlisted


def test_a_step_naming_an_unlisted_spice_is_caught():
    recipe = _recipe("A simple curry.")
    step = recipe.steps[0].model_copy(
        update={"instruction": "Bloom\nAdd the turmeric."}
    )

    assert unlisted_flavors(recipe.model_copy(update={"steps": [step]})) == ["turmeric"]
