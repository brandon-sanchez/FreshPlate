"""PostgREST contract tests for reading a recipe's last cook."""

from __future__ import annotations

from decimal import Decimal
from typing import Any
from uuid import UUID

import httpx
import pytest

from app.services.cook_history import CookHistoryError, SupabaseCookHistorySource

HOUSEHOLD = UUID("00000000-0000-4000-8000-0000000000aa")
RECIPE = UUID("00000000-0000-4000-8000-0000000000f1")


def _source(
    body: Any, status: int = 200, token: str = " user-jwt "
) -> tuple[SupabaseCookHistorySource, list[httpx.Request]]:
    requests: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(status, json=body)

    http = httpx.AsyncClient(transport=httpx.MockTransport(respond))
    return SupabaseCookHistorySource(token, http_client=http), requests


@pytest.fixture(autouse=True)
def supabase_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "app.services.supabase_rest.settings.supabase_url",
        "https://project.supabase.co",
    )
    monkeypatch.setattr(
        "app.services.cook_history.settings.supabase_publishable_key", "publishable"
    )


@pytest.mark.asyncio
async def test_reads_the_latest_cook_of_the_recipe_as_the_caller() -> None:
    source, requests = _source(
        [
            {
                "deductions": [
                    {"food_id": "f-eggs", "confirmed_amount": 2, "committed_amount": 0},
                    {
                        "food_id": "f-oil",
                        "confirmed_amount": "29.6",
                        "committed_amount": "29.6",
                    },
                ]
            }
        ]
    )

    amounts = await source.last_confirmed_amounts(HOUSEHOLD, RECIPE)

    assert amounts == {"f-eggs": Decimal(2), "f-oil": Decimal("29.6")}
    [request] = requests
    assert request.url.path == "/rest/v1/cook_events"
    assert dict(request.url.params) == {
        "select": "deductions",
        "household_id": f"eq.{HOUSEHOLD}",
        "recipe_id": f"eq.{RECIPE}",
        "order": "cooked_at.desc",
        "limit": "1",
    }
    assert request.headers["authorization"] == "Bearer user-jwt"
    assert request.headers["apikey"] == "publishable"


@pytest.mark.asyncio
async def test_a_recipe_never_cooked_has_no_history() -> None:
    source, _ = _source([])

    assert await source.last_confirmed_amounts(HOUSEHOLD, RECIPE) == {}


@pytest.mark.asyncio
async def test_deductions_without_a_food_are_left_out() -> None:
    source, _ = _source(
        [{"deductions": [{"inventory_item_id": "old-item", "confirmed_amount": 1}]}]
    )

    assert await source.last_confirmed_amounts(HOUSEHOLD, RECIPE) == {}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("body", "status"),
    [
        ({"message": "boom"}, 500),
        ({"not": "a list"}, 200),
        ([{"deductions": "nope"}], 200),
        ([{"deductions": [{"food_id": "f", "confirmed_amount": "NaN"}]}], 200),
        ([{"deductions": [{"food_id": "f"}]}], 200),
    ],
)
async def test_failed_or_malformed_reads_raise(body: Any, status: int) -> None:
    source, _ = _source(body, status)

    with pytest.raises(CookHistoryError):
        await source.last_confirmed_amounts(HOUSEHOLD, RECIPE)


@pytest.mark.asyncio
async def test_a_missing_token_raises_without_a_request() -> None:
    source, requests = _source([], token="  ")

    with pytest.raises(CookHistoryError):
        await source.last_confirmed_amounts(HOUSEHOLD, RECIPE)
    assert requests == []
