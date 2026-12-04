from __future__ import annotations

import json
import logging

import httpx
import pytest
from pydantic import SecretStr

from app.api.me import get_account_store
from app.services.account_store import AccountStoreError, SupabaseAccountStore
from tests.conftest import SigningKey

USER = "00000000-0000-0000-0000-000000000001"


class FakeAccounts:
    def __init__(self, *, error: bool = False) -> None:
        self.deleted: list[str] = []
        self.error = error

    async def delete_account(self, user_id: str) -> None:
        if self.error:
            raise AccountStoreError("down")
        self.deleted.append(user_id)


@pytest.fixture
def delete_me(client, signing_key: SigningKey, patch_jwks):
    patch_jwks([signing_key])

    def send(accounts: FakeAccounts, *, auth: bool = True) -> httpx.Response:
        client.app.dependency_overrides[get_account_store] = lambda: accounts
        token = signing_key.sign(sub=USER)
        headers = {"Authorization": f"Bearer {token}"} if auth else {}
        return client.delete("/api/me", headers=headers)

    yield send
    client.app.dependency_overrides.clear()


def test_deletes_the_callers_account(delete_me):
    accounts = FakeAccounts()

    response = delete_me(accounts)

    assert response.status_code == 204
    assert response.content == b""
    assert accounts.deleted == [USER]


def test_requires_a_signed_in_caller(delete_me):
    accounts = FakeAccounts()

    response = delete_me(accounts, auth=False)

    assert response.status_code == 401
    assert accounts.deleted == []


def test_reports_unavailable_when_supabase_fails(delete_me, caplog):
    with caplog.at_level(logging.WARNING, logger="app.api.me"):
        response = delete_me(FakeAccounts(error=True))

    assert response.status_code == 503
    assert response.json() == {
        "error": "Account deletion is unavailable",
        "code": "ACCOUNT_DELETE_UNAVAILABLE",
    }
    assert "Account deletion failed: down" in caplog.text


@pytest.fixture
def supabase(monkeypatch):
    settings = "app.services.account_store.settings"
    monkeypatch.setattr(f"{settings}.supabase_url", "https://sb.test")
    monkeypatch.setattr(f"{settings}.supabase_secret_key", SecretStr("sb_secret"))
    requests: list[httpx.Request] = []
    responses: list[httpx.Response] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return responses.pop(0)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return SupabaseAccountStore(client), requests, responses


@pytest.mark.asyncio
async def test_store_calls_the_rpc_with_the_secret_key(supabase):
    store, requests, responses = supabase
    responses.append(httpx.Response(204))

    await store.delete_account(USER)

    [rpc] = requests
    assert rpc.method == "POST"
    assert str(rpc.url) == "https://sb.test/rest/v1/rpc/delete_account"
    assert rpc.headers["apikey"] == "sb_secret"
    assert "authorization" not in rpc.headers
    assert json.loads(rpc.content) == {"p_user_id": USER}


@pytest.mark.asyncio
async def test_store_raises_when_supabase_refuses(supabase):
    store, _, responses = supabase
    responses.append(
        httpx.Response(
            409,
            json={
                "code": "23503",
                "message": "update or delete violates foreign key constraint",
                "details": f"Key (user_id)=({USER}) is still referenced.",
            },
        )
    )

    with pytest.raises(AccountStoreError) as raised:
        await store.delete_account(USER)

    assert str(raised.value) == (
        "Supabase returned HTTP 409: 23503 update or delete violates foreign"
        " key constraint"
    )
    assert USER not in str(raised.value)
