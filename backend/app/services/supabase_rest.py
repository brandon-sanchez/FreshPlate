"""HTTP requests to the Supabase project the backend is configured for."""

from __future__ import annotations

from typing import Any

import httpx

from app.core.config import settings, validate_supabase_url


class SupabaseRequestError(RuntimeError):
    """Raised when Supabase is not configured, unreachable, or returns an error."""


def backend_headers() -> dict[str, str]:
    """Return the auth headers for a request made with the backend key.

    The secret key goes in `apikey` alone. The legacy service-role JWT is the
    fallback, and Supabase also needs it as the bearer token.

    Raises:
        SupabaseRequestError: Neither backend key is configured.
    """
    secret = settings.supabase_secret_key.get_secret_value()
    if secret:
        return {"apikey": secret}
    legacy = settings.supabase_service_role_key.get_secret_value()
    if not legacy:
        raise SupabaseRequestError("Supabase backend key is not configured")
    return {"apikey": legacy, "Authorization": f"Bearer {legacy}"}


async def request(
    client: httpx.AsyncClient,
    method: str,
    path: str,
    *,
    headers: dict[str, str],
    timeout: float,
    **kwargs: Any,
) -> httpx.Response:
    """Send a request to `path` under the Supabase URL and return the response.

    Args:
        client: The shared HTTP client.
        method: The HTTP method.
        path: The path after the project URL, such as `rest/v1/rpc/name`.
        headers: Auth headers. `Accept: application/json` is added.
        timeout: Seconds to wait for the whole request.
        **kwargs: Passed to `httpx.AsyncClient.request`, such as `json`.

    Returns:
        The response, which always has a 2xx status.

    Raises:
        SupabaseRequestError: The Supabase URL is missing or insecure, the
            request failed, or Supabase returned an error status.
    """
    try:
        base = validate_supabase_url(settings.supabase_url)
    except ValueError as exc:
        raise SupabaseRequestError("Supabase URL must use a secure origin") from exc
    if not base:
        raise SupabaseRequestError("Supabase URL is not configured")
    try:
        response = await client.request(
            method,
            f"{base}/{path}",
            headers={"Accept": "application/json", **headers},
            timeout=timeout,
            **kwargs,
        )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise SupabaseRequestError(
            f"Supabase returned HTTP {exc.response.status_code}"
            + _postgrest_error(exc.response)
        ) from exc
    except httpx.HTTPError as exc:
        raise SupabaseRequestError("Supabase request failed") from exc
    return response


def _postgrest_error(response: httpx.Response) -> str:
    # Only `code` and `message`: `details` can quote row values, such as ids.
    try:
        body = response.json()
    except ValueError:
        return ""
    if not isinstance(body, dict) or "code" not in body:
        return ""
    return f": {body['code']} {body.get('message', '')}".rstrip()
