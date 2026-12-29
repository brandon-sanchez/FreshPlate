from __future__ import annotations

import asyncio
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from app.api.cook import get_cook_food_source, get_cook_history_source
from app.main import create_app
from app.services.cook_history import CookHistoryError
from app.services.food_lines import FoodLinesError
from tests.conftest import HOUSEHOLD_ID, FakeFoodLineSource, SigningKey

RECIPE_ID = "00000000-0000-4000-8000-0000000000f1"
OIL_ID = "00000000-0000-4000-8000-00000000000a"
EGGS_ID = "00000000-0000-4000-8000-00000000000b"
SALT_ID = "00000000-0000-4000-8000-00000000000c"
GONE_ID = "00000000-0000-4000-8000-00000000000e"
NEW_RICE_ID = "00000000-0000-4000-8000-00000000000f"

OIL = {"id": OIL_ID, "name": "Olive oil", "available": 500, "stock_base": "ml"}
EGGS = {
    "id": EGGS_ID,
    "name": "Eggs",
    "available": 4,
    "stock_base": "each",
    "each_label": "egg",
    "whole_units_only": True,
}
SALT = {
    "id": SALT_ID,
    "name": "Salt",
    "available": 1,
    "stock_base": "each",
    "each_label": "container",
}
RICE = {"id": NEW_RICE_ID, "name": "Rice", "available": 300, "stock_base": "g"}


def ingredient(
    name: str, food_id: str | None, amount: float | None, unit: str
) -> dict[str, Any]:
    return {
        "name": name,
        "inventory_item_id": food_id,
        "use_amount": amount,
        "unit": unit,
    }


class FakeHistory:
    def __init__(self, amounts: dict[str, float] | None = None) -> None:
        self.amounts = {k: Decimal(str(v)) for k, v in (amounts or {}).items()}
        self.calls: list[tuple[UUID, UUID]] = []

    async def last_confirmed_amounts(
        self, household_id: UUID, recipe_id: UUID
    ) -> dict[str, Decimal]:
        self.calls.append((household_id, recipe_id))
        return dict(self.amounts)


class _FailingFoods(FakeFoodLineSource):
    async def list_food_lines(self, household_id: Any) -> list[Any]:
        raise FoodLinesError("down")


class _FailingHistory(FakeHistory):
    async def last_confirmed_amounts(
        self, household_id: UUID, recipe_id: UUID
    ) -> dict[str, Decimal]:
        raise CookHistoryError("down")


@pytest.fixture
def make_client(signing_key: SigningKey, patch_jwks):
    patch_jwks([signing_key])
    headers = {"Authorization": f"Bearer {signing_key.sign()}"}

    def build(foods: FakeFoodLineSource, history: FakeHistory):
        app = create_app()
        app.dependency_overrides[get_cook_food_source] = lambda: foods
        app.dependency_overrides[get_cook_history_source] = lambda: history
        return TestClient(app), headers

    return build


def check(make_client, *ingredients: dict[str, Any], foods=None, history=None):
    client, headers = make_client(
        foods or FakeFoodLineSource([OIL, EGGS, SALT, RICE]), history or FakeHistory()
    )
    return client.post(
        "/api/cook/readiness",
        headers=headers,
        json={
            "household_id": HOUSEHOLD_ID,
            "recipe_id": RECIPE_ID,
            "ingredients": list(ingredients),
        },
    )


def data_of(response) -> dict[str, Any]:
    assert response.status_code == 200, response.text
    return response.json()["data"]


def test_foods_and_the_last_cook_are_read_at_the_same_time(make_client):
    both_reading = asyncio.Barrier(2)

    class Foods(FakeFoodLineSource):
        async def list_food_lines(self, household_id: Any) -> list[Any]:
            await asyncio.wait_for(both_reading.wait(), timeout=1)
            return await super().list_food_lines(household_id)

    class History(FakeHistory):
        async def last_confirmed_amounts(
            self, household_id: UUID, recipe_id: UUID
        ) -> dict[str, Decimal]:
            await asyncio.wait_for(both_reading.wait(), timeout=1)
            return await super().last_confirmed_amounts(household_id, recipe_id)

    response = check(
        make_client,
        ingredient("Eggs", EGGS_ID, 2, "egg"),
        foods=Foods([EGGS]),
        history=History(),
    )

    assert data_of(response)["ready"] is True


def test_a_recipe_never_cooked_needs_its_own_converted_amounts(make_client):
    data = data_of(
        check(
            make_client,
            ingredient("Olive oil", OIL_ID, 2, "tbsp"),
            ingredient("Eggs", EGGS_ID, 1.5, "egg"),
        )
    )

    assert data == {
        "ready": True,
        "foods": [
            {
                "food_id": OIL_ID,
                "name": "Olive oil",
                "lines": [0],
                "state": "ready",
                "available": 500.0,
                "needed": 29.6,
                "unit": "ml",
            },
            {
                "food_id": EGGS_ID,
                "name": "Eggs",
                "lines": [1],
                "state": "ready",
                "available": 4.0,
                "needed": 2.0,
                "unit": "egg",
            },
        ],
    }


def test_history_joins_on_the_recipe_id_and_uses_the_confirmed_amount(make_client):
    history = FakeHistory({EGGS_ID: 6})

    data = data_of(
        check(make_client, ingredient("Eggs", EGGS_ID, 2, "egg"), history=history)
    )

    assert history.calls == [(UUID(HOUSEHOLD_ID), UUID(RECIPE_ID))]
    assert data["foods"][0] == {
        "food_id": EGGS_ID,
        "name": "Eggs",
        "lines": [0],
        "state": "low",
        "available": 4.0,
        "needed": 6.0,
        "unit": "egg",
    }
    assert data["ready"] is False


def test_a_confirmed_amount_beyond_what_was_committed_is_still_needed(make_client):
    one_egg = {**EGGS, "available": 1}

    data = data_of(
        check(
            make_client,
            ingredient("Eggs", EGGS_ID, 2, "egg"),
            foods=FakeFoodLineSource([one_egg]),
            history=FakeHistory({EGGS_ID: 2}),
        )
    )

    assert (data["ready"], data["foods"][0]["state"], data["foods"][0]["needed"]) == (
        False,
        "low",
        2.0,
    )


def test_green_requires_the_full_amount(make_client):
    exactly = {**OIL, "available": 29.6}
    short = {**OIL, "available": 29.5}

    ready = data_of(
        check(
            make_client,
            ingredient("Olive oil", OIL_ID, 2, "tbsp"),
            foods=FakeFoodLineSource([exactly]),
        )
    )
    low = data_of(
        check(
            make_client,
            ingredient("Olive oil", OIL_ID, 2, "tbsp"),
            foods=FakeFoodLineSource([short]),
        )
    )

    assert (ready["ready"], ready["foods"][0]["state"]) == (True, "ready")
    assert (low["ready"], low["foods"][0]["state"]) == (False, "low")


@pytest.mark.parametrize("confirmed", [{}, {NEW_RICE_ID: 205.6}])
def test_using_all_of_a_finely_measured_food_is_ready(make_client, confirmed):
    data = data_of(
        check(
            make_client,
            ingredient("Rice", NEW_RICE_ID, 205.55, "g"),
            foods=FakeFoodLineSource([{**RICE, "available": 205.55}]),
            history=FakeHistory(confirmed),
        )
    )

    assert (data["ready"], data["foods"][0]["state"]) == (True, "ready")


def test_a_food_with_no_stock_left_is_missing(make_client):
    data = data_of(
        check(
            make_client,
            ingredient("Butter", GONE_ID, 20, "g"),
            ingredient("Eggs", EGGS_ID, 2, "egg"),
        )
    )

    assert data["ready"] is False
    assert data["foods"][0] == {
        "food_id": None,
        "name": "Butter",
        "lines": [0],
        "state": "missing",
        "available": 0.0,
        "needed": None,
        "unit": None,
    }


def test_an_ingredient_rematches_a_food_by_normalized_name(make_client):
    data = data_of(check(make_client, ingredient("  rice ", GONE_ID, 100, "g")))

    assert (data["ready"], data["foods"][0]["food_id"], data["foods"][0]["state"]) == (
        True,
        NEW_RICE_ID,
        "ready",
    )


def test_kitchen_basics_are_left_out_and_lines_sharing_a_food_are_summed(make_client):
    data = data_of(
        check(
            make_client,
            ingredient("Salt", None, 1, "pinch"),
            ingredient("Olive oil", OIL_ID, 2, "tbsp"),
            ingredient("Olive oil", OIL_ID, 1, "tsp"),
        )
    )

    assert [
        (food["food_id"], food["lines"], food["needed"]) for food in data["foods"]
    ] == [(OIL_ID, [1, 2], 34.5)]


@pytest.mark.parametrize(
    ("amount", "unit"), [(1, "pinch"), (0, "to taste"), (0, "cup"), (None, "cup")]
)
def test_seasoning_and_zero_amounts_need_only_some_stock(make_client, amount, unit):
    data = data_of(check(make_client, ingredient("Salt", SALT_ID, amount, unit)))

    assert data["ready"] is True
    assert (data["foods"][0]["state"], data["foods"][0]["needed"]) == ("ready", 0.0)


def test_an_amount_that_cannot_convert_is_unknown_and_does_not_block(make_client):
    data = data_of(
        check(
            make_client,
            ingredient("Eggs", EGGS_ID, 2, "cup"),
            ingredient("Olive oil", OIL_ID, 2, "tbsp"),
        )
    )

    assert data["ready"] is True
    assert data["foods"][0] == {
        "food_id": EGGS_ID,
        "name": "Eggs",
        "lines": [0],
        "state": "unknown",
        "available": 4.0,
        "needed": None,
        "unit": "egg",
    }


def test_an_unknown_food_does_not_hide_another_food_running_short(make_client):
    data = data_of(
        check(
            make_client,
            ingredient("Eggs", EGGS_ID, 2, "cup"),
            ingredient("Rice", NEW_RICE_ID, 400, "g"),
        )
    )

    assert data["ready"] is False
    assert [food["state"] for food in data["foods"]] == ["unknown", "low"]


@pytest.mark.parametrize(
    ("eggs", "state", "needed", "ready"),
    [(5, "low", 5.0, False), (4, "unknown", None, True)],
)
def test_a_partly_convertible_food_is_low_only_when_that_part_exceeds_stock(
    make_client, eggs, state, needed, ready
):
    data = data_of(
        check(
            make_client,
            ingredient("Eggs", EGGS_ID, eggs, "egg"),
            ingredient("Beaten eggs", EGGS_ID, 1, "cup"),
        )
    )

    assert data["ready"] is ready
    food = data["foods"][0]
    assert (food["lines"], food["state"], food["needed"]) == ([0, 1], state, needed)


@pytest.mark.parametrize(("confirmed", "state"), [(3, "ready"), (6, "low")])
def test_a_confirmed_amount_settles_an_ingredient_that_cannot_convert(
    make_client, confirmed, state
):
    data = data_of(
        check(
            make_client,
            ingredient("Eggs", EGGS_ID, 2, "cup"),
            history=FakeHistory({EGGS_ID: confirmed}),
        )
    )

    food = data["foods"][0]
    assert (food["state"], food["needed"]) == (state, float(confirmed))
    assert data["ready"] is (state == "ready")


def test_unreadable_foods_or_history_are_unavailable(make_client):
    foods_down = check(
        make_client, ingredient("Eggs", EGGS_ID, 2, "egg"), foods=_FailingFoods([])
    )
    history_down = check(
        make_client, ingredient("Eggs", EGGS_ID, 2, "egg"), history=_FailingHistory()
    )

    for response in (foods_down, history_down):
        assert response.status_code == 503
        assert response.json()["code"] == "COOK_UNAVAILABLE"


def test_signed_out_callers_are_rejected(make_client):
    client, _ = make_client(FakeFoodLineSource([]), FakeHistory())

    response = client.post(
        "/api/cook/readiness",
        json={
            "household_id": HOUSEHOLD_ID,
            "recipe_id": RECIPE_ID,
            "ingredients": [ingredient("Eggs", EGGS_ID, 2, "egg")],
        },
    )

    assert response.status_code == 401
