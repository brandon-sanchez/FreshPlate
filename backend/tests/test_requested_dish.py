from typing import get_args

import pytest

from app.ai.agents import dish
from app.ai.agents.dish import DishRequest, RequestedDish, dish_request, requested_dish
from app.ai.agents.diversity import recipe_directions


@pytest.mark.parametrize(
    ("occasion", "dish"),
    [
        ("An after-school snack", "snack"),
        ("A snack, no nuts", "snack"),
        ("Dessert for two", "dessert"),
        ("Something sweet after the movie", "dessert"),
        ("Dinner and dessert", "meal"),
        ("Dessert wine pairing dinner", "meal"),
        ("Dinner (no snack), then dessert", "meal"),
        ("Dinner, no snacks or dessert", "meal"),
        ("No snack or dessert please", "meal"),
        ("Skip dessert", "meal"),
        ("I do not want dessert", "meal"),
        ("I don't want a snack", "meal"),
        ("Something dessert-free", "meal"),
        ("A no-dessert night", "meal"),
        ("Date night", "meal"),
    ],
)
def test_free_text_asks_for_a_snack_or_dessert_only_when_unambiguous(
    occasion: str, dish: str
) -> None:
    assert requested_dish({"occasion": occasion}) == dish


@pytest.mark.parametrize(
    ("meal", "dish"),
    [("Snack", "snack"), (" dessert ", "dessert"), ("Dinner", "meal")],
)
def test_the_which_meal_answer_decides_over_free_text(meal: str, dish: str) -> None:
    assert requested_dish({"meal": meal, "occasion": "Something sweet"}) == dish


@pytest.mark.parametrize("dish", get_args(RequestedDish))
def test_every_dish_has_directions(dish: RequestedDish) -> None:
    item = {
        "id": "f",
        "name": "Oats",
        "quantity": 1.0,
        "unit": "g",
        "units": ["g"],
        "lot_count": 1,
        "expiration_date": None,
        "days_until_expiration": None,
        "is_expiring": False,
        "food": {"category": "Grains & Bread"},
    }

    [direction] = recipe_directions([item], 1, dish=dish)

    assert f"into a real {dish}" in direction


def test_the_free_text_answer_is_the_named_dish() -> None:
    request = dish_request({"meal": "Lunch", "occasion": "  lemon \n rice "})

    assert request == DishRequest("meal", "lemon rice")


@pytest.mark.parametrize("preferences", [{}, {"occasion": "  "}, {"meal": "Dinner"}])
def test_no_free_text_names_no_dish_and_sets_no_rule(preferences: dict) -> None:
    request = dish_request(preferences)

    assert request.named is None
    assert request.rule() is None
    assert not request.named_dish_wins


def test_a_named_dish_wins_over_the_meal_rule_by_default() -> None:
    request = dish_request({"meal": "Lunch", "occasion": "apple salad"})

    assert request.named_dish_wins
    assert '"apple salad"' in request.rule()
    assert "wins over the meal rule" in request.rule()


def test_one_constant_switches_the_named_dish_rule_off(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(dish, "NAMED_DISH_WINS", False)

    request = dish_request({"meal": "Lunch", "occasion": "apple salad"})

    assert not request.named_dish_wins
    assert "must still be a real meal" in request.rule()


def test_every_slot_of_a_named_dish_writes_that_dish() -> None:
    items = [
        {
            "id": name,
            "name": name,
            "quantity": 1.0,
            "unit": "g",
            "units": ["g"],
            "lot_count": 1,
            "expiration_date": None,
            "days_until_expiration": None,
            "is_expiring": False,
            "food": {"category": category},
        }
        for name, category in (("Chickpeas", "Canned Goods"), ("Spinach", "Produce"))
    ]

    directions = recipe_directions(items, 6, named_dish=True)

    assert "write the classic version of that dish" in directions[0]
    assert "write a quicker, simpler version of that dish" in directions[1]
    for direction in directions:
        assert "if the cook's words name a dish, write" in direction
        assert "never the dish the cook named" in direction
        assert "Make it the star" not in direction
