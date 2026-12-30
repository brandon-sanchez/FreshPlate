"""Test fixtures: signing keypair, JWKS server, token factory, TestClient."""

from __future__ import annotations

import base64
import json
import threading
import time
from collections.abc import Callable, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jose import jwt

from app.core import auth as auth_module
from app.core.config import Settings
from app.inventory.food_facts import FoodLine
from app.main import create_app


def _b64url_uint(value: int, byte_length: int) -> str:
    """Encode an EC coordinate as base64url with no padding (RFC 7518)."""
    raw = value.to_bytes(byte_length, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _jwk_from_ec_private(key: ec.EllipticCurvePrivateKey, kid: str) -> dict[str, Any]:
    """Build the public-half JWK (what JWKS would publish)."""
    public_numbers = key.public_key().public_numbers()
    return {
        "kty": "EC",
        "crv": "P-256",
        "alg": "ES256",
        "use": "sig",
        "kid": kid,
        "x": _b64url_uint(public_numbers.x, 32),
        "y": _b64url_uint(public_numbers.y, 32),
    }


def _ec_pem(key: ec.EllipticCurvePrivateKey) -> str:
    return key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")


class SigningKey:
    """Bundle of a private EC key + matching kid + JWK form for tests."""

    def __init__(self, kid: str) -> None:
        self.kid = kid
        self._private = ec.generate_private_key(ec.SECP256R1())
        self.pem = _ec_pem(self._private)
        self.jwk = _jwk_from_ec_private(self._private, kid)

    def sign(
        self,
        *,
        sub: str = "00000000-0000-0000-0000-000000000001",
        aud: str = "authenticated",
        exp_offset: int = 3600,
        extra_claims: dict[str, Any] | None = None,
    ) -> str:
        now = int(time.time())
        claims: dict[str, Any] = {
            "sub": sub,
            "aud": aud,
            "iat": now,
            "exp": now + exp_offset,
        }
        if extra_claims:
            claims.update(extra_claims)
        return jwt.encode(
            claims,
            self.pem,
            algorithm="ES256",
            headers={"kid": self.kid},
        )


@pytest.fixture
def signing_key() -> SigningKey:
    return SigningKey(kid="test-key-1")


@pytest.fixture
def rotated_key() -> SigningKey:
    return SigningKey(kid="test-key-2")


@pytest.fixture
def patch_jwks(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[Callable[[list[SigningKey]], list[int]]]:
    """Point the app at a loopback JWKS server that publishes the given keys.

    Yields a setter that takes the current key list and returns a counter list
    (single-element, incremented on each fetch) so tests can assert refetch
    counts. Resets the module cache before and after each test.
    """
    fetch_count = [0]
    published: list[SigningKey] = []

    class JwksHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            fetch_count[0] += 1
            body = json.dumps({"keys": [k.jwk for k in published]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), JwksHandler)
    thread = threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True)
    thread.start()
    for name in ("NO_PROXY", "no_proxy"):
        monkeypatch.setenv(name, "127.0.0.1")
    monkeypatch.setattr(
        Settings,
        "supabase_jwks_url",
        f"http://127.0.0.1:{server.server_port}/jwks.json",
    )

    def install(keys: list[SigningKey]) -> list[int]:
        published[:] = keys
        return fetch_count

    auth_module.clear_jwks_cache()
    yield install
    auth_module.clear_jwks_cache()
    server.shutdown()
    server.server_close()
    thread.join()


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app())


HOUSEHOLD_ID = "00000000-0000-4000-8000-0000000000aa"


class FakeFoodLineSource:
    def __init__(
        self, lines: list[dict[str, Any]], basics: list[str] | None = None
    ) -> None:
        self.lines = lines
        self.basics = basics or []
        self.household_ids: list[Any] = []
        self.basics_household_ids: list[Any] = []

    async def list_food_lines(self, household_id: Any) -> list[Any]:
        self.household_ids.append(household_id)
        return [FoodLine.model_validate(line) for line in self.lines]

    async def list_kitchen_basics(self, household_id: Any) -> list[str]:
        self.basics_household_ids.append(household_id)
        return list(self.basics)
