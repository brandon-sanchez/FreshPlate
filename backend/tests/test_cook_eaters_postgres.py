"""set_cook_eaters and cook_eater_shares contract tests against local PostgreSQL."""

# ruff: noqa: E501

from __future__ import annotations

import json
from decimal import Decimal
from uuid import uuid4

import pytest

from tests.pg_support import (
    DB,
    DSN,
    FOODS_MIGRATIONS,
    MIGRATIONS,
    OTHER,
    USER,
    disposable_database,
    household,
    q,
    while_holding,
)

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")

BEFORE_EATERS = tuple(sorted((
    *FOODS_MIGRATIONS,
    "20260905130000_add_demo_household_reset.sql",
    "20261113120000_add_cook_recipe_v2.sql",
    "20261113130000_add_cook_event_lines.sql",
    "20261115180000_restrict_cook_event_writes.sql",
    "20261116100000_reset_demo_household_into_foods_and_lots.sql",
    "20261117120000_refuse_cook_on_changed_stock.sql",
    "20261117200000_drop_inventory_items_and_cook_recipe.sql",
)))
EATERS = "20261215160000_add_cook_eaters.sql"
STRANGER = "00000000-0000-0000-0000-000000000003"


@pytest.fixture(scope="module")
def database():
    for db in disposable_database(BEFORE_EATERS):
        db.run(f"INSERT INTO auth.users VALUES ({q(STRANGER)}); INSERT INTO public.profiles VALUES ({q(STRANGER)});")
        home = household(db)
        db.run(
            "INSERT INTO cook_events(household_id, user_id, recipe_id, operation_id, recipe_snapshot, deductions, request_deductions)"
            f" SELECT {q(home)}, {q(USER)}, r, {q(uuid4())}, jsonb_build_object('recipe_id', r), '[]', '[]'"
            f" FROM (SELECT {q(uuid4())}::uuid AS r) t;"
        )
        db.run((MIGRATIONS / EATERS).read_text())
        db.earlier_home = home
        yield db


def shared_household(db: DB) -> str:
    home = household(db)
    db.run(f"INSERT INTO household_members VALUES ({q(home)}, {q(OTHER)});")
    return home


def cook(db: DB, home: str, *, user: str = USER) -> str:
    recipe = str(uuid4())
    snapshot = q(json.dumps({"recipe_id": recipe, "title": "Stew"}))
    result = db.json(
        f"SELECT public.cook_recipe_v2({q(home)}, {q(uuid4())}, {q(recipe)}, {snapshot}::jsonb, '[]', '[]');",
        role="authenticated", user=user,
    )
    return result["cook_event_id"]


def set_eaters_sql(event: str, members, guests) -> str:
    return f"SELECT public.set_cook_eaters({q(event)}, {q(json.dumps(members))}::jsonb, {guests});"


def set_eaters(db: DB, event: str, members, guests=0, *, user: str = USER):
    return db.json(set_eaters_sql(event, members, guests), role="authenticated", user=user)


def set_eaters_error(db: DB, event: str, members, guests=0, *, user: str | None = USER) -> str:
    result = db.run(
        set_eaters_sql(event, members, guests), role="authenticated", user=user, check=False
    )
    assert result.returncode != 0
    return result.stderr


def eaters(db: DB, event: str):
    return db.json(
        "SELECT json_build_object("
        "'members', coalesce((SELECT json_agg(json_build_object('user_id', user_id, 'servings', servings) ORDER BY user_id)"
        f"  FROM cook_event_eaters WHERE cook_event_id = {q(event)}), '[]'),"
        f"'guests', (SELECT guest_servings FROM cook_events WHERE id = {q(event)}));"
    )


def shares(db: DB, home: str, *, user: str = USER) -> dict[str, Decimal]:
    rows = db.run(
        f"SELECT user_id || ' ' || share FROM cook_eater_shares WHERE household_id = {q(home)};",
        role="authenticated", user=user,
    )
    return {uid: Decimal(share) for uid, share in (row.split() for row in rows.splitlines())}


def test_a_cook_starts_with_the_cook_eating_one_serving(database):
    event = cook(database, household(database))

    assert eaters(database, event) == {"members": [{"user_id": USER, "servings": 1}], "guests": 0}


def test_cooks_recorded_before_eaters_existed_get_the_cook_eating_one_serving(database):
    [row] = database.json(
        "SELECT json_agg(json_build_object('user_id', ce.user_id, 'servings', ce.servings)) FROM cook_event_eaters ce"
        f" JOIN cook_events e ON e.id = ce.cook_event_id WHERE e.household_id = {q(database.earlier_home)};"
    )

    assert row == {"user_id": USER, "servings": 1}


def test_two_phones_answering_at_once_leave_only_the_later_answer(database):
    home = shared_household(database)
    event = cook(database, home)
    later = [{"user_id": USER, "servings": 2}]

    while_holding(
        database,
        set_eaters_sql(event, [{"user_id": OTHER, "servings": 3}], 1),
        lambda: set_eaters(database, event, later, 0),
        role="authenticated", user=OTHER,
    )

    assert eaters(database, event) == {"members": later, "guests": 0}


def test_set_cook_eaters_replaces_members_and_guests_and_repeats_the_same(database):
    home = shared_household(database)
    event = cook(database, home)
    members = [{"user_id": OTHER, "servings": 0.75}, {"user_id": USER, "servings": 2}]

    first = set_eaters(database, event, members, 3)
    second = set_eaters(database, event, members, 3, user=OTHER)

    assert first == second == {"cook_event_id": event, "members": members, "guest_servings": 3}
    assert eaters(database, event) == {
        "members": [{"user_id": USER, "servings": 2}, {"user_id": OTHER, "servings": 0.75}],
        "guests": 3,
    }


def test_servings_take_two_decimals_from_a_hundredth_to_99(database):
    home = shared_household(database)
    event = cook(database, home)

    set_eaters(database, event, [{"user_id": USER, "servings": 0.01}, {"user_id": OTHER, "servings": 99}], 0.33)

    assert eaters(database, event) == {
        "members": [{"user_id": USER, "servings": 0.01}, {"user_id": OTHER, "servings": 99}],
        "guests": 0.33,
    }


def test_only_guests_may_have_eaten(database):
    event = cook(database, household(database))

    set_eaters(database, event, [], 4)

    assert eaters(database, event) == {"members": [], "guests": 4}


def test_guests_count_toward_the_cooks_servings_but_never_a_persons_or_the_households(database):
    home = shared_household(database)
    event = cook(database, home)

    set_eaters(database, event, [{"user_id": USER, "servings": 2}, {"user_id": OTHER, "servings": 1}], 1)

    assert shares(database, home) == {USER: Decimal("0.5"), OTHER: Decimal("0.25")}
    assert sum(shares(database, home).values()) == Decimal("0.75")


def test_a_cook_eaten_only_by_guests_gives_the_household_no_share(database):
    home = household(database)
    event = cook(database, home)

    set_eaters(database, event, [], 2)

    assert shares(database, home) == {}


def test_the_default_cook_gives_its_cook_the_whole_share(database):
    home = household(database)
    cook(database, home)

    assert shares(database, home) == {USER: Decimal(1)}


@pytest.mark.parametrize(
    ("members", "guests", "error"),
    [
        ([{"user_id": STRANGER, "servings": 1}], 0, "EATER_NOT_MEMBER"),
        ([{"user_id": USER, "servings": 1}, {"user_id": USER, "servings": 1}], 0, "listed twice"),
        ([], 0, "Someone must have eaten"),
        ([{"user_id": USER, "servings": 0}], 0, "Invalid eaters"),
        ([{"user_id": USER, "servings": 0.755}], 0, "Invalid eaters"),
        ([{"user_id": USER, "servings": 99.01}], 0, "Invalid eaters"),
        ([{"user_id": USER, "servings": "1"}], 0, "Invalid eaters"),
        ([{"user_id": USER}], 0, "Invalid eaters"),
        ([{"user_id": USER, "servings": 1}], -1, "Invalid eaters"),
        ([{"user_id": USER, "servings": 1}], 0.125, "Invalid eaters"),
        ([{"user_id": USER, "servings": 1}], "NULL", "Invalid eaters"),
        ({"user_id": USER, "servings": 1}, 0, "Invalid eaters"),
    ],
)
def test_invalid_eaters_are_refused_and_change_nothing(database, members, guests, error):
    event = cook(database, household(database))
    set_eaters(database, event, [{"user_id": USER, "servings": 2}], 1)

    assert error in set_eaters_error(database, event, members, guests)
    assert eaters(database, event) == {"members": [{"user_id": USER, "servings": 2}], "guests": 1}


def test_only_members_of_the_cooks_household_may_set_its_eaters(database):
    event = cook(database, household(database))

    assert "Household membership required" in set_eaters_error(database, event, [], 1, user=OTHER)
    assert "Authentication required" in set_eaters_error(database, event, [], 1, user=None)
    assert "COOK_EVENT_NOT_FOUND" in set_eaters_error(database, str(uuid4()), [], 1)


def test_members_can_read_but_not_write_eaters_and_others_see_nothing(database):
    home = household(database)
    event = cook(database, home)

    assert database.run(f"SELECT count(*) FROM cook_event_eaters WHERE cook_event_id = {q(event)};", role="authenticated", user=USER) == "1"
    assert database.run(f"SELECT count(*) FROM cook_event_eaters WHERE cook_event_id = {q(event)};", role="authenticated", user=OTHER) == "0"
    assert shares(database, home, user=OTHER) == {}
    for write in (
        f"INSERT INTO cook_event_eaters VALUES ({q(event)}, {q(USER)}, 5);",
        f"UPDATE cook_event_eaters SET servings = 5 WHERE cook_event_id = {q(event)};",
        f"DELETE FROM cook_event_eaters WHERE cook_event_id = {q(event)};",
    ):
        result = database.run(write, role="authenticated", user=USER, check=False)
        assert "permission denied" in result.stderr


def test_deleting_a_user_or_a_cook_removes_their_eater_rows(database):
    home = household(database)
    leaver = str(uuid4())
    database.run(f"INSERT INTO auth.users VALUES ({q(leaver)}); INSERT INTO profiles VALUES ({q(leaver)}); INSERT INTO household_members VALUES ({q(home)}, {q(leaver)});")
    event = cook(database, home)
    set_eaters(database, event, [{"user_id": USER, "servings": 1}, {"user_id": leaver, "servings": 1}])

    database.run(f"DELETE FROM auth.users WHERE id = {q(leaver)};")
    assert eaters(database, event)["members"] == [{"user_id": USER, "servings": 1}]

    database.run(f"DELETE FROM cook_events WHERE id = {q(event)};")
    assert database.run(f"SELECT count(*) FROM cook_event_eaters WHERE cook_event_id = {q(event)};") == "0"
