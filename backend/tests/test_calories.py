"""Counting a cook's calories from its event lines."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from app.inventory.calories import CookCalories, cook_calories

D = Decimal


def facts(food_id: str, name: str, **changes: Any) -> dict[str, Any]:
    row = {
        "id": food_id,
        "name": name,
        "stock_base": "g",
        "each_label": None,
        "grams_per_each": None,
        "ml_per_each": None,
        "g_per_ml": None,
        "household_units": {},
        "profile_key": name.lower(),
        "profile_g_per_ml": None,
        "profile_unit_grams": {},
        "profile_kcal_per_100g": 100,
        "profile_kcal_estimated": False,
    }
    return {**row, **changes}


def line(food_id: str, mode: str = "draw", **changes: Any) -> dict[str, Any]:
    row = {
        "ingredient": f"ingredient of {food_id}",
        "food_id": food_id,
        "recipe_amount": 1,
        "recipe_unit": "cup",
        "mode": mode,
        "stock_amount": None if mode == "small" else 100,
        "draws": [{"lot_id": "lot-1", "amount": 100}] if mode == "draw" else [],
        "shortfall": 0,
    }
    return {**row, **changes}


RICE = facts("rice", "Rice", profile_kcal_per_100g=365)
GARLIC = facts(
    "garlic",
    "Garlic",
    stock_base="each",
    each_label="head",
    profile_unit_grams={"head": 50},
    profile_kcal_per_100g=149,
)
OIL = facts(
    "oil",
    "Olive oil",
    stock_base="ml",
    profile_g_per_ml=0.92,
    profile_kcal_per_100g=884,
)
FOODS = {row["id"]: row for row in (RICE, GARLIC, OIL)}


def test_drawn_grams_counts_and_items_use_their_weight():
    lines = [
        line(
            "rice",
            draws=[{"lot_id": "a", "amount": 150}, {"lot_id": "b", "amount": 50}],
        ),
        line("garlic", draws=[{"lot_id": "c", "amount": 2}]),
    ]
    assert cook_calories(lines, FOODS) == CookCalories(kcal=D("730") + D("149"))


def test_a_shortfall_counts_as_used():
    lines = [line("rice", draws=[{"lot_id": "a", "amount": 60}], shortfall=40)]
    assert cook_calories(lines, FOODS).kcal == D("365")


def test_a_small_line_counts_its_recipe_amount_and_to_taste_counts_nothing():
    cumin = facts(
        "cumin",
        "Cumin",
        stock_base="each",
        each_label="jar",
        profile_g_per_ml=0.43,
        profile_kcal_per_100g=375,
    )
    lines = [
        line("cumin", "small", recipe_amount=2, recipe_unit="tsp"),
        line("rice", "small", recipe_amount=0, recipe_unit="to taste"),
    ]
    result = cook_calories(lines, {**FOODS, "cumin": cumin})
    assert result.kcal.quantize(D("0.1")) == D("15.9")
    assert result.uncounted_foods == ()


def test_a_to_taste_line_names_no_food():
    salt = facts("salt", "Sea salt blend", profile_key=None, profile_kcal_per_100g=None)
    tajin = facts(
        "tajin", "Tajin", profile_kcal_per_100g=250, profile_kcal_estimated=True
    )
    lines = [
        line("salt", "small", recipe_amount=0, recipe_unit="to taste"),
        line("tajin", "small", recipe_amount=0, recipe_unit="to taste"),
    ]
    assert cook_calories(lines, {"salt": salt, "tajin": tajin}) == CookCalories(
        kcal=D(0)
    )


def test_foods_without_data_are_named_not_guessed():
    mystery = facts(
        "mystery", "Mystery sauce", profile_key=None, profile_kcal_per_100g=None
    )
    jar = facts("jar", "Salsa", stock_base="each", each_label="jar")
    lines = [
        line("rice"),
        line("mystery"),
        line("jar", draws=[{"lot_id": "j", "amount": 1}]),
        line("oil", "ask", stock_amount=None),
        line("gone", ingredient="Saffron"),
    ]
    result = cook_calories(lines, {**FOODS, "mystery": mystery, "jar": jar})
    assert result.kcal == D("365")
    assert result.uncounted_foods == ("Mystery sauce", "Salsa", "Olive oil", "Saffron")


def test_estimated_calories_are_counted_and_named():
    tajin = facts(
        "tajin", "Tajín", profile_kcal_per_100g=250, profile_kcal_estimated=True
    )
    lines = [line("tajin", draws=[{"lot_id": "t", "amount": 10}]), line("rice")]
    result = cook_calories(lines, {**FOODS, "tajin": tajin})
    assert result.kcal == D("25") + D("365")
    assert result.estimated_foods == ("Tajín",)


def test_a_food_counted_on_one_line_and_not_another_is_named_as_uncounted():
    lines = [
        line("oil", draws=[{"lot_id": "o", "amount": 10}]),
        line("oil", "ask", stock_amount=None),
    ]
    result = cook_calories(lines, FOODS)
    assert result.kcal.quantize(D("0.01")) == D("81.33")
    assert result.uncounted_foods == ("Olive oil",)


def test_a_cook_with_no_lines_has_no_calories():
    assert cook_calories([], FOODS) == CookCalories(kcal=D(0))
