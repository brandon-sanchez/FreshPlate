"""Account deletion through Supabase with the backend secret key."""

from __future__ import annotations

from typing import Protocol

import httpx

from app.core.config import settings
from app.services.supabase_rest import SupabaseRequestError, backend_headers, request


class AccountStoreError(RuntimeError):
    """Raised when Supabase cannot be reached or refuses the deletion."""


class AccountStore(Protocol):
    """Deletes user accounts."""

    async def delete_account(self, user_id: str) -> None:
        """Delete the user's auth account and every row that belongs to them."""


class SupabaseAccountStore:
    """Calls the `delete_account` RPC, which only the service role may execute."""

    def __init__(self, http_client: httpx.AsyncClient) -> None:
        self._http = http_client

    async def delete_account(self, user_id: str) -> None:
        """Delete the user's account and data in one database transaction.

        Deleting a user that no longer exists succeeds and changes nothing.

        Raises:
            AccountStoreError: Supabase is not configured, cannot be reached,
                or returned an error status.
        """
        try:
            await request(
                self._http,
                "POST",
                "rest/v1/rpc/delete_account",
                headers=backend_headers(),
                json={"p_user_id": user_id},
                timeout=settings.account_delete_timeout_seconds,
            )
        except SupabaseRequestError as exc:
            raise AccountStoreError(str(exc)) from exc
