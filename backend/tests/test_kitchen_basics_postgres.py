"""Kitchen basics read access and feed session tests against a disposable PostgreSQL cluster."""

# ruff: noqa: E501

from __future__ import annotations

import json
from uuid import uuid4

import pytest

from tests.pg_support import (
    DSN,
    KITCHEN_BASICS_MIGRATIONS,
    OTHER,
    USER,
    disposable_database,
    household,
    q,
)

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")


@pytest.fixture(scope="module")
def database():
    yield from disposable_database(KITCHEN_BASICS_MIGRATIONS)


def basics(db, household_id, *, user=USER):
    return db.json(
        "SELECT coalesce(json_agg(name ORDER BY created_at, name), '[]') FROM kitchen_basics "
        f"WHERE household_id = {q(household_id)}",
        role="authenticated",
        user=user,
    )


def test_only_members_read_the_list(database):
    home = household(database)

    assert "Salt" in basics(database, home)
    assert basics(database, home, user=OTHER) == []
    anonymous = database.run(
        "SELECT count(*) FROM kitchen_basics", role="anon", check=False
    )
    assert "permission denied" in anonymous.stderr


def test_a_feed_session_keeps_the_basics_it_was_generated_with(database):
    session_id = str(uuid4())
    session = {
        "id": session_id,
        "inventory": [],
        "preferences": {},
        "usable_items": [{"id": "spinach", "name": "Spinach"}],
        "retrieved_recipes": [],
        "exclude_titles": [],
        "retrieval_cursor": 0,
        "kitchen_basics": ["Salt", "Olive oil"],
    }
    row = database.json(
        "SELECT row_to_json(s) FROM public.create_recipe_feed_session("
        f"{q(USER)}, {q(json.dumps(session))}::jsonb, '[]'::jsonb) s",
        role="service_role",
    )

    assert row["kitchen_basics"] == ["Salt", "Olive oil"]


def test_a_household_a_client_creates_starts_with_the_same_list(database):
    home = str(uuid4())

    database.run(
        f"INSERT INTO households VALUES ({q(home)})", role="authenticated", user=USER
    )
    database.run(f"INSERT INTO household_members VALUES ({q(home)}, {q(USER)})")

    assert basics(database, home) == basics(database, household(database))
