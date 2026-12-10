"""Endpoints about the signed-in user's own account."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.core.auth import CurrentUserId
from app.services.account_store import (
    AccountStore,
    AccountStoreError,
    SupabaseAccountStore,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["auth"])

_UNAVAILABLE = {
    "error": "Account deletion is unavailable",
    "code": "ACCOUNT_DELETE_UNAVAILABLE",
}


def get_account_store(request: Request) -> AccountStore:
    """Return the account store backed by the app's shared HTTP client."""
    return SupabaseAccountStore(request.app.state.supabase_http_client)


@router.get("/me")
async def get_me(user_id: CurrentUserId) -> dict:
    """Returns the caller's Supabase user id. Used to smoke-test JWT auth."""
    return {"data": {"user_id": user_id}}


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    user_id: CurrentUserId,
    accounts: AccountStore = Depends(get_account_store),
) -> Response:
    """Delete the caller's account and all of their data permanently.

    Households the caller alone belongs to go with everything in them. A
    household shared with other members stays without the caller. Repeating
    the request after a success also returns 204.

    Raises:
        HTTPException: 401 for a missing or invalid JWT. 503
            `ACCOUNT_DELETE_UNAVAILABLE` when Supabase cannot confirm the
            deletion. Retrying is safe.
    """
    # TODO(#295): Revoke the user's Sign in with Apple token first; it needs
    # the App Store Connect .p8 key.
    try:
        await accounts.delete_account(user_id)
    except AccountStoreError as exc:
        logger.warning("Account deletion failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=_UNAVAILABLE
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
