"""Read how much a household confirmed using the last time it cooked a recipe."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any, Protocol
from uuid import UUID

import httpx

from app.core.config import settings
from app.services.supabase_rest import SupabaseRequestError, request


class CookHistoryError(RuntimeError):
    """The household's cook history could not be read."""


class CookHistorySource(Protocol):
    """Where the readiness check reads a recipe's last cook."""

    async def last_confirmed_amounts(
        self, household_id: UUID, recipe_id: UUID
    ) -> dict[str, Decimal]:
        """Return the latest cook's confirmed amount per food id.

        Amounts are in each food's stock base. Empty when the household never
        cooked the recipe.

        Raises:
            CookHistoryError: When the history cannot be read.
        """
        ...


class SupabaseCookHistorySource:
    """Read ``public.cook_events`` through PostgREST as the caller.

    Row-level security limits the rows to households the caller belongs to,
    so a household the caller is not in reads as no history.
    """

    def __init__(self, user_token: str, *, http_client: httpx.AsyncClient) -> None:
        self._user_token = user_token.strip()
        self._http_client = http_client

    async def last_confirmed_amounts(
        self, household_id: UUID, recipe_id: UUID
    ) -> dict[str, Decimal]:
        """Return the latest cook's ``confirmed_amount`` per ``food_id``.

        Uses each deduction's confirmed amount, never its committed amount,
        so a cook that stock could not fully cover still asks for what was
        used. Deductions without a food id are left out.

        Raises:
            CookHistoryError: When Supabase is not configured, the read
                fails, or a row is malformed.
        """
        api_key = settings.supabase_publishable_key or settings.supabase_anon_key
        if not api_key or not self._user_token:
            raise CookHistoryError("Supabase read credentials are missing")
        try:
            response = await request(
                self._http_client,
                "GET",
                "rest/v1/cook_events",
                headers={
                    "apikey": api_key,
                    "Authorization": f"Bearer {self._user_token}",
                },
                timeout=settings.recipe_feed_store_timeout_seconds,
                params={
                    "select": "deductions",
                    "household_id": f"eq.{household_id}",
                    "recipe_id": f"eq.{recipe_id}",
                    "order": "cooked_at.desc",
                    "limit": "1",
                },
            )
            rows = response.json()
        except (SupabaseRequestError, ValueError) as exc:
            raise CookHistoryError("Reading cook_events failed") from exc
        if not isinstance(rows, list):
            raise CookHistoryError("cook_events returned invalid rows")
        return _confirmed_amounts(rows[0]) if rows else {}


def _confirmed_amounts(row: Any) -> dict[str, Decimal]:
    deductions = row.get("deductions") if isinstance(row, dict) else None
    if not isinstance(deductions, list):
        raise CookHistoryError("cook_events returned invalid deductions")
    amounts: dict[str, Decimal] = {}
    for line in deductions:
        if not isinstance(line, dict) or not isinstance(line.get("food_id"), str):
            continue
        try:
            amount = Decimal(str(line["confirmed_amount"]))
        except (KeyError, InvalidOperation) as exc:
            raise CookHistoryError("cook_events returned invalid deductions") from exc
        if not amount.is_finite() or amount < 0:
            raise CookHistoryError("cook_events returned invalid deductions")
        amounts[line["food_id"]] = amount
    return amounts
