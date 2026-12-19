"""Home layout schema and RLS tests against a disposable PostgreSQL cluster."""

# ruff: noqa: E501

from __future__ import annotations

import json

import pytest

from tests.pg_support import DSN, OTHER, USER, disposable_database, q

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")

LAYOUT = [
    {
        "id": "needs_a_look",
        "hidden": False,
        "cards": [{"id": "expired", "hidden": False}],
    }
]


@pytest.fixture(scope="module")
def database():
    yield from disposable_database(("20261215120000_add_home_layouts.sql",))


@pytest.fixture(autouse=True)
def empty_table(database):
    database.run("DELETE FROM home_layouts")


def upsert_sql(user: str, layout: object) -> str:
    return (
        f"INSERT INTO home_layouts (user_id, layout) VALUES ({q(user)}, {q(json.dumps(layout))}) "
        "ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id, layout = EXCLUDED.layout"
    )


def saved_layout(db, user: str, *, as_user: str | None = None):
    return db.json(
        f"SELECT layout FROM home_layouts WHERE user_id = {q(user)}",
        role="authenticated",
        user=as_user or user,
    )


def test_a_user_saves_and_resaves_their_layout(database):
    database.run(upsert_sql(USER, LAYOUT), role="authenticated", user=USER)
    changed = [{**LAYOUT[0], "hidden": True}]
    database.run(upsert_sql(USER, changed), role="authenticated", user=USER)

    assert saved_layout(database, USER) == changed


def test_resaving_stamps_updated_at(database):
    database.run(upsert_sql(USER, LAYOUT))
    database.run("UPDATE home_layouts SET updated_at = now() - interval '1 day'")
    database.run(upsert_sql(USER, LAYOUT), role="authenticated", user=USER)

    age = database.run(
        "SELECT now() - updated_at < interval '1 minute' FROM home_layouts"
    )
    assert age == "t"


def test_another_user_cannot_read_or_overwrite_a_layout(database):
    database.run(upsert_sql(USER, LAYOUT), role="authenticated", user=USER)

    assert saved_layout(database, USER, as_user=OTHER) is None
    write = database.run(
        upsert_sql(USER, []), role="authenticated", user=OTHER, check=False
    )
    assert write.returncode != 0
    assert "row-level security" in write.stderr
    database.run(
        f"UPDATE home_layouts SET layout = '[]' WHERE user_id = {q(USER)}",
        role="authenticated",
        user=OTHER,
    )
    assert saved_layout(database, USER) == LAYOUT


def test_a_user_cannot_move_their_layout_to_another_account(database):
    database.run(upsert_sql(USER, LAYOUT), role="authenticated", user=USER)

    moved = database.run(
        f"UPDATE home_layouts SET user_id = {q(OTHER)} WHERE user_id = {q(USER)}",
        role="authenticated",
        user=USER,
        check=False,
    )

    assert moved.returncode != 0
    assert "row-level security" in moved.stderr


def test_signed_out_callers_have_no_access(database):
    database.run(upsert_sql(USER, LAYOUT))

    read = database.run("SELECT * FROM home_layouts", role="anon", check=False)

    assert read.returncode != 0
    assert "permission denied" in read.stderr


@pytest.mark.parametrize("layout", [{"id": "x"}, "rows", [{"id": "x" * 9000}]])
def test_a_layout_must_be_a_small_array(database, layout):
    result = database.run(
        upsert_sql(USER, layout), role="authenticated", user=USER, check=False
    )

    assert result.returncode != 0
    assert "home_layouts_layout_check" in result.stderr


def test_deleting_the_account_deletes_its_layout(database):
    database.run(upsert_sql(OTHER, LAYOUT))

    database.run(f"DELETE FROM auth.users WHERE id = {q(OTHER)}")

    assert database.run("SELECT count(*) FROM home_layouts") == "0"
    database.run(f"INSERT INTO auth.users VALUES ({q(OTHER)})")
    database.run(f"INSERT INTO public.profiles VALUES ({q(OTHER)})")
