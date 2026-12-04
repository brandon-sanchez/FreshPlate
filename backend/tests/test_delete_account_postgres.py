# ruff: noqa: E501

from __future__ import annotations

import json
from uuid import uuid4

import pytest

from tests.pg_support import (
    DB,
    DSN,
    FOODS_MIGRATIONS,
    OTHER,
    USER,
    add_lot,
    disposable_database,
    household,
    q,
)

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")


@pytest.fixture
def database():
    yield from disposable_database(
        FOODS_MIGRATIONS
        + (
            "20260906011345_create_saved_recipes.sql",
            "20261203120000_add_delete_account.sql",
        )
    )


def cook_event(db: DB, home: str, user: str) -> str:
    recipe = str(uuid4())
    snapshot = q(json.dumps({"recipe_id": recipe}))
    return db.run(
        "INSERT INTO cook_events(household_id, user_id, recipe_id, operation_id, recipe_snapshot, deductions, request_deductions)"
        f" VALUES ({q(home)}, {q(user)}, {q(recipe)}, {q(uuid4())}, {snapshot}, '[]', '[]') RETURNING id;"
    )


def save_recipe(db: DB, home: str, user: str) -> None:
    recipe = str(uuid4())
    snapshot = q(json.dumps({"recipe_id": recipe, "title": "Soup"}))
    db.run(
        "INSERT INTO saved_recipes(household_id, recipe_id, recipe, saved_by)"
        f" VALUES ({q(home)}, {q(recipe)}, {snapshot}, {q(user)});"
    )


def count(db: DB, table: str, where: str) -> int:
    return int(db.run(f"SELECT count(*) FROM {table} WHERE {where};"))


def column(db: DB, table: str, name: str, home: str) -> str:
    return db.run(f"SELECT {name} FROM {table} WHERE household_id = {q(home)};")


def delete_account(db: DB, user: str, **who):
    return db.run(f"SELECT public.delete_account({q(user)});", **who)


def test_deletes_a_sole_members_household_data_and_auth_user(database):
    home = household(database)
    add_lot(database, home, "Rice", "g", 500)
    cook_event(database, home, USER)
    save_recipe(database, home, USER)

    delete_account(database, USER, role="service_role")

    assert count(database, "auth.users", f"id = {q(USER)}") == 0
    assert count(database, "households", f"id = {q(home)}") == 0
    for table in ("household_members", "foods", "lots", "cook_events", "saved_recipes"):
        assert count(database, table, f"household_id = {q(home)}") == 0, table


def test_keeps_a_shared_household_for_its_other_members(database):
    shared = household(database, USER)
    database.run(f"INSERT INTO household_members VALUES ({q(shared)}, {q(OTHER)});")
    add_lot(database, shared, "Milk", "ml", 1000, user=OTHER)
    theirs = cook_event(database, shared, OTHER)
    cook_event(database, shared, USER)
    save_recipe(database, shared, USER)
    save_recipe(database, shared, OTHER)

    delete_account(database, USER, role="service_role")

    assert count(database, "auth.users", f"id = {q(USER)}") == 0
    assert (
        count(database, "households", f"id = {q(shared)} AND created_by IS NULL") == 1
    )
    assert column(database, "household_members", "user_id", shared) == OTHER
    assert column(database, "cook_events", "id", shared) == theirs
    assert column(database, "saved_recipes", "saved_by", shared) == OTHER
    assert count(database, "lots", f"household_id = {q(shared)}") == 1


def test_a_second_call_for_a_deleted_user_does_nothing(database):
    household(database)
    delete_account(database, USER, role="service_role")

    delete_account(database, USER, role="service_role")

    assert count(database, "auth.users", f"id = {q(OTHER)}") == 1


def test_rejects_a_null_user(database):
    result = database.run("SELECT public.delete_account(NULL);", check=False)

    assert result.returncode != 0
    assert "User id is required" in result.stderr


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_clients_cannot_execute(database, role):
    household(database)

    result = database.run(
        f"SELECT public.delete_account({q(USER)});", role=role, user=USER, check=False
    )

    assert result.returncode != 0
    assert "permission denied" in result.stderr
    assert count(database, "auth.users", f"id = {q(USER)}") == 1
