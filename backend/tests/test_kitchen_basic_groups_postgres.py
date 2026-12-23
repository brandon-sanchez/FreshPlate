"""Spice group, tick and arrangement tests against a disposable PostgreSQL cluster."""

# ruff: noqa: E501

from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest

from tests.pg_support import (
    BASIC_GROUPS_MIGRATION,
    DSN,
    KITCHEN_BASICS_MIGRATIONS,
    OTHER,
    UNGROUPED_BASICS_MIGRATIONS,
    USER,
    disposable_database,
    holding,
    household,
    q,
    wait_until_blocked,
    while_holding,
)

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")

ON_HAND_LIMIT = 30
PAST_DEADLOCK_TIMEOUT_S = 1.5


@pytest.fixture(scope="module")
def database():
    yield from disposable_database(
        (*KITCHEN_BASICS_MIGRATIONS, "20261214120000_add_delete_account.sql")
    )


@pytest.fixture
def home(database):
    return household(database)


def basic(name: str, *, on_hand: bool = True, id: str | None = None) -> dict:
    return {"id": id or str(uuid4()), "name": name, "on_hand": on_hand}


def group(name: str, *basics: dict, id: str | None = None) -> dict:
    return {"id": id or str(uuid4()), "name": name, "basics": list(basics)}


def arrange_sql(home: str, revision: object, groups: object) -> str:
    return (
        f"SELECT public.arrange_kitchen_basics({q(home)}, {revision}, "
        f"{q(json.dumps(groups))}::jsonb);"
    )


def arrange(db, home, revision, groups, *, user=USER) -> int:
    return int(
        db.run(arrange_sql(home, revision, groups), role="authenticated", user=user)
    )


def refused(db, home, revision, groups, *, user=USER, role="authenticated") -> str:
    result = db.run(
        arrange_sql(home, revision, groups), role=role, user=user, check=False
    )
    assert result.returncode != 0
    return result.stderr


def tick_sql(basic_id: str, on_hand: bool) -> str:
    return f"UPDATE kitchen_basics SET on_hand = {on_hand} WHERE id = {q(basic_id)};"


def tick(db, basic_id, on_hand, *, user=USER, check=True):
    return db.run(
        tick_sql(basic_id, on_hand), role="authenticated", user=user, check=check
    )


def revision(db, home) -> int:
    return int(
        db.run(f"SELECT kitchen_basics_revision FROM households WHERE id = {q(home)}")
    )


def listed(db, home) -> list:
    return db.json(
        f"""
        SELECT coalesce(json_agg(json_build_array(g.name, (
            SELECT coalesce(json_agg(json_build_array(b.name, b.on_hand) ORDER BY b.position), '[]')
            FROM kitchen_basics b WHERE b.group_id = g.id)) ORDER BY g.position), '[]')
        FROM kitchen_basic_groups g WHERE g.household_id = {q(home)}
        """
    )


def basic_names(db, home) -> list[str]:
    return sorted(
        db.json(
            f"SELECT coalesce(json_agg(name), '[]') FROM kitchen_basics WHERE household_id = {q(home)}"
        )
    )


def test_basics_that_predate_groups_stay_on_hand_and_ungrouped():
    for db in disposable_database(UNGROUPED_BASICS_MIGRATIONS):
        home = household(db)
        db.run(
            f"INSERT INTO kitchen_basics (household_id, name) VALUES ({q(home)}, 'Sumac')"
        )

        db.apply((BASIC_GROUPS_MIGRATION,))

        assert db.json(
            "SELECT json_agg(DISTINCT jsonb_build_array(on_hand, group_id, position)) "
            f"FROM kitchen_basics WHERE household_id = {q(home)}"
        ) == [[True, None, 0]]
        assert "Sumac" in basic_names(db, home)


def test_a_member_saves_groups_and_items_in_order(database, home):
    saved = arrange(
        database,
        home,
        0,
        [
            group(" Warm   spices ", basic("Cinnamon"), basic("Nutmeg", on_hand=False)),
            group("Empty"),
            group("Staples", basic(" Sea  salt ")),
        ],
    )

    assert saved == revision(database, home) == 1
    assert listed(database, home) == [
        ["Warm spices", [["Cinnamon", True], ["Nutmeg", False]]],
        ["Empty", []],
        ["Staples", [["Sea salt", True]]],
    ]
    assert basic_names(database, home) == ["Cinnamon", "Nutmeg", "Sea salt"]


def test_only_members_read_the_revision_that_the_list_was_saved_at(database, home):
    arrange(database, home, 0, [group("Spices")])
    read = f"SELECT kitchen_basics_revision FROM households WHERE id = {q(home)}"

    assert database.run(read, role="authenticated", user=USER) == "1"
    assert database.run(read, role="authenticated", user=OTHER) == ""


def test_a_member_reads_only_their_own_household_through_one_policy():
    for db in disposable_database(UNGROUPED_BASICS_MIGRATIONS):
        homes = {USER: household(db), OTHER: household(db, OTHER)}

        db.apply((BASIC_GROUPS_MIGRATION,))

        for user, home in homes.items():
            read = "SELECT json_agg(id) FROM households"
            assert db.json(read, role="authenticated", user=user) == [home]
        assert db.json(
            "SELECT json_agg(policyname) FROM pg_policies "
            "WHERE tablename = 'households' AND cmd IN ('SELECT', 'ALL')"
        ) == ["Household members can view their household"]


def test_an_arrangement_save_keeps_ticks_made_meanwhile(database, home):
    cumin, sumac = basic("Cumin"), basic("Sumac", on_hand=False)
    spices = group("Spices", cumin, sumac)
    arrange(database, home, 0, [spices])
    tick(database, cumin["id"], False)
    tick(database, sumac["id"], True)

    arrange(database, home, 1, [{**spices, "name": "Everyday"}])

    assert listed(database, home) == [["Everyday", [["Cumin", False], ["Sumac", True]]]]


def test_a_removed_item_comes_back_with_the_tick_it_is_saved_with(database, home):
    cumin, sumac = basic("Cumin", on_hand=False), basic("Sumac")
    spices = group("Spices", cumin, sumac)
    arrange(database, home, 0, [spices])
    arrange(database, home, 1, [])
    assert basic_names(database, home) == []

    arrange(database, home, 2, [spices])

    assert listed(database, home) == [["Spices", [["Cumin", False], ["Sumac", True]]]]


def test_two_names_swap_in_one_save(database, home):
    first, second = basic("Cumin", on_hand=False), basic("Sumac")
    one, two = group("Herbs", first), group("Spices", second)
    arrange(database, home, 0, [one, two])

    arrange(
        database,
        home,
        1,
        [
            {**one, "name": "Spices", "basics": [{**first, "name": "Sumac"}]},
            {**two, "name": "Herbs", "basics": [{**second, "name": "Cumin"}]},
        ],
    )

    assert listed(database, home) == [
        ["Spices", [["Sumac", False]]],
        ["Herbs", [["Cumin", True]]],
    ]


def test_items_move_out_of_a_group_that_is_removed_and_replaced(database, home):
    kept, dropped = basic("Cumin", on_hand=False), basic("Sumac")
    old, other = group("Other", kept, dropped), group("Spices")
    arrange(database, home, 0, [old, other])

    arrange(
        database, home, 1, [{**other, "name": "Other", "basics": [kept]}, group("New")]
    )

    assert listed(database, home) == [["Other", [["Cumin", False]]], ["New", []]]
    assert basic_names(database, home) == ["Cumin"]


def test_a_stale_revision_changes_nothing(database, home):
    arrange(database, home, 0, [group("Spices", basic("Cumin"))])

    error = refused(database, home, 0, [group("Late")])

    assert "KITCHEN_BASICS_CHANGED" in error
    assert revision(database, home) == 1
    assert listed(database, home) == [["Spices", [["Cumin", True]]]]


def test_the_second_of_two_concurrent_saves_is_refused(database, home):
    error = while_holding(
        database,
        arrange_sql(home, 0, [group("First")]),
        lambda: refused(database, home, 0, [group("Second")]),
        role="authenticated",
        user=USER,
    )

    assert "KITCHEN_BASICS_CHANGED" in error
    assert listed(database, home) == [["First", []]]


def test_a_tick_that_waits_on_an_arrangement_save_is_kept(database, home):
    cumin = basic("Cumin")
    spices = group("Spices", cumin)
    arrange(database, home, 0, [spices])

    while_holding(
        database,
        arrange_sql(home, 1, [{**spices, "basics": [{**cumin, "name": "Jeera"}]}]),
        lambda: tick(database, cumin["id"], False),
        role="authenticated",
        user=USER,
    )

    assert listed(database, home) == [["Spices", [["Jeera", False]]]]


def test_an_arrangement_save_that_waits_on_a_tick_keeps_it(database, home):
    cumin = basic("Cumin", on_hand=False)
    spices = group("Spices", cumin)
    arrange(database, home, 0, [spices])

    while_holding(
        database,
        tick_sql(cumin["id"], True),
        lambda: arrange(database, home, 1, [{**spices, "name": "Everyday"}]),
        role="authenticated",
        user=USER,
    )

    assert listed(database, home) == [["Everyday", [["Cumin", True]]]]


@pytest.mark.parametrize(
    "extra_wait",
    [0, PAST_DEADLOCK_TIMEOUT_S],
    ids=["the tick would be aborted", "the save would be aborted"],
)
def test_a_save_that_swaps_two_names_and_a_tick_on_one_both_succeed(
    database, home, extra_wait
):
    # A tick rechecks its item's name only when the item's new row version
    # doesn't fit on the same page, so the list has to fill whole pages.
    items = [basic(f"Spice {n:03} {'x' * 28}", on_hand=False) for n in range(150)]
    first, between, last = items[70:73]
    spices = group("Spices", *items)
    arrange(database, home, 0, [spices])
    swapped = {first["id"]: last["name"], last["id"]: first["name"]}
    renamed = [{**i, "name": swapped.get(i["id"], i["name"])} for i in items]

    with ThreadPoolExecutor() as pool:
        with holding(
            database, tick_sql(between["id"], True), role="authenticated", user=USER
        ):
            save = pool.submit(
                arrange, database, home, 1, [{**spices, "basics": renamed}]
            )
            wait_until_blocked(database, save)
            ticked = pool.submit(tick, database, last["id"], True)
            wait_until_blocked(database, save, ticked)
            # Postgres looks for a deadlock once per lock wait, after 1 s.
            time.sleep(extra_wait)
        ticked.result()
        assert save.result() == 2

    on_hand = [i["id"] in (between["id"], last["id"]) for i in items]
    assert listed(database, home) == [
        ["Spices", [[i["name"], held] for i, held in zip(renamed, on_hand)]]
    ]


def test_a_non_member_changes_nothing_and_learns_nothing(database, home):
    arrange(database, home, 0, [group("Spices", basic("Cumin"))])

    current = refused(database, home, 1, [], user=OTHER)
    stale = refused(database, home, 0, "nonsense", user=OTHER)
    missing = refused(database, str(uuid4()), 0, [], user=OTHER)
    anonymous = refused(database, home, 1, [], user=None, role="anon")

    assert "Household membership required" in current
    assert current == stale == missing
    assert "permission denied" in anonymous
    assert listed(database, home) == [["Spices", [["Cumin", True]]]]
    read_groups = "SELECT count(*) FROM kitchen_basic_groups"
    assert database.run(read_groups, role="authenticated", user=OTHER) == "0"
    assert database.run(read_groups, role="authenticated", user=USER) != "0"


def test_another_households_ids_are_refused(database, home):
    theirs = household(database, OTHER)
    their_basic = basic("Cumin")
    their_group = group("Spices", their_basic)
    arrange(database, theirs, 0, [their_group], user=OTHER)

    for groups in (
        [group("Mine", id=their_group["id"])],
        [group("Mine", basic("Mine", id=their_basic["id"]))],
    ):
        assert "KITCHEN_BASICS_INVALID" in refused(database, home, 0, groups)

    assert listed(database, theirs) == [["Spices", [["Cumin", True]]]]
    assert listed(database, home) == []
    assert revision(database, home) == 0


@pytest.mark.parametrize(
    "groups",
    [
        [group("Spices"), group(" spices ")],
        [group("Spices", basic("Cumin")), group("Herbs", basic("CUMIN "))],
    ],
    ids=["groups", "items in different groups"],
)
def test_names_are_unique_within_a_household(database, home, groups):
    assert "KITCHEN_BASICS_DUPLICATE" in refused(database, home, 0, groups)
    assert listed(database, home) == []


REPEATED = str(uuid4())


@pytest.mark.parametrize(
    "groups",
    [
        None,
        {},
        ["Spices"],
        [{"id": str(uuid4()), "name": "Spices"}],
        [{"id": str(uuid4()), "name": "Spices", "basics": None}],
        [{"name": "Spices", "basics": []}],
        [group("Spices", id="not-a-uuid")],
        [group("  ")],
        [group("x" * 41)],
        [group("Spices", basic(""))],
        [group("Spices", basic("x" * 41))],
        [group("Spices", {"id": str(uuid4()), "name": "Cumin"})],
        [group("Spices", {"id": str(uuid4()), "name": "Cumin", "on_hand": "maybe"})],
        [group("Spices", {"name": "Cumin", "on_hand": True})],
        [group("One", id=REPEATED), group("Two", id=REPEATED)],
        [group("Spices", basic("One", id=REPEATED), basic("Two", id=REPEATED))],
    ],
)
def test_a_malformed_arrangement_is_refused_whole(database, home, groups):
    before = basic_names(database, home)

    assert "KITCHEN_BASICS_INVALID" in refused(database, home, 0, groups)

    assert basic_names(database, home) == before
    assert revision(database, home) == 0


def test_an_arrangement_needs_a_revision(database, home):
    assert "KITCHEN_BASICS_INVALID" in refused(database, home, "NULL", [])


def numbered(count: int, *, on_hand: bool = False) -> list[dict]:
    return [basic(f"Spice {n}", on_hand=on_hand) for n in range(count)]


def test_a_household_lists_at_most_two_hundred_items_in_thirty_groups(database, home):
    items = numbered(201)
    groups = [group(f"Group {n}") for n in range(31)]

    assert "KITCHEN_BASICS_FULL" in refused(database, home, 0, [group("All", *items)])
    assert "KITCHEN_BASICS_FULL" in refused(database, home, 0, groups)
    arrange(database, home, 0, [group("All", *items[:200]), *groups[:29]])

    assert len(basic_names(database, home)) == 200
    assert len(listed(database, home)) == 30


def test_an_arrangement_save_respects_the_on_hand_limit(database, home):
    ticked = numbered(ON_HAND_LIMIT, on_hand=True)
    extra = basic("Extra")
    spices = group("Spices", *ticked)
    arrange(database, home, 0, [spices])

    error = refused(database, home, 1, [{**spices, "basics": [*ticked, extra]}])
    arrange(database, home, 1, [{**spices, "basics": [*ticked[1:], extra]}])

    assert "KITCHEN_BASICS_FULL" in error
    assert "Extra" in basic_names(database, home)


def test_two_phones_cannot_both_tick_the_last_free_slot(database, home):
    ticked = numbered(ON_HAND_LIMIT - 1, on_hand=True)
    first, second = basic("First", on_hand=False), basic("Second", on_hand=False)
    arrange(database, home, 0, [group("Spices", *ticked, first, second)])

    late = while_holding(
        database,
        tick_sql(first["id"], True),
        lambda: tick(database, second["id"], True, check=False),
        role="authenticated",
        user=USER,
    )

    assert "KITCHEN_BASICS_FULL" in late.stderr
    tick(database, ticked[0]["id"], False)
    tick(database, second["id"], True)
    on_hand = {name for name, ticked in listed(database, home)[0][1] if ticked}
    assert len(on_hand) == ON_HAND_LIMIT
    assert {"First", "Second"} <= on_hand


def test_unticking_makes_room_for_a_basic_the_client_inserts(database, home):
    ticked = numbered(ON_HAND_LIMIT, on_hand=True)
    arrange(database, home, 0, [group("Spices", *ticked)])
    insert = f"INSERT INTO kitchen_basics (household_id, name) VALUES ({q(home)}, 'Butter')"

    full = database.run(insert, role="authenticated", user=USER, check=False)
    tick(database, ticked[0]["id"], False)
    database.run(insert, role="authenticated", user=USER)

    assert "KITCHEN_BASICS_FULL" in full.stderr
    assert "Butter" in basic_names(database, home)


def test_only_a_member_ticks_and_only_the_tick_is_writable(database, home):
    cumin = basic("Cumin")
    arrange(database, home, 0, [group("Spices", cumin)])

    tick(database, cumin["id"], False, user=OTHER)
    assert listed(database, home) == [["Spices", [["Cumin", True]]]]

    for column, value in (("name", "'Jeera'"), ("group_id", "NULL"), ("position", "5")):
        denied = database.run(
            f"UPDATE kitchen_basics SET {column} = {value} WHERE id = {q(cumin['id'])}",
            role="authenticated",
            user=USER,
            check=False,
        )
        assert "permission denied" in denied.stderr, column


@pytest.mark.parametrize(
    "sql",
    [
        "INSERT INTO kitchen_basic_groups (household_id, name, position) VALUES ({home}, 'Mine', 0)",
        "UPDATE kitchen_basic_groups SET name = 'Mine' WHERE household_id = {home}",
        "DELETE FROM kitchen_basic_groups WHERE household_id = {home}",
        "UPDATE households SET kitchen_basics_revision = 9 WHERE id = {home}",
        "INSERT INTO households (id, kitchen_basics_revision) VALUES (gen_random_uuid(), 9)",
    ],
)
def test_clients_cannot_write_groups_or_the_revision_directly(database, home, sql):
    arrange(database, home, 0, [group("Spices")])

    denied = database.run(
        sql.format(home=q(home)), role="authenticated", user=USER, check=False
    )

    assert "permission denied" in denied.stderr
    assert listed(database, home) == [["Spices", []]]


def test_clients_create_and_rename_a_household(database):
    home = str(uuid4())

    database.run(
        f"INSERT INTO households (id, created_by, name) VALUES ({q(home)}, {q(USER)}, 'Ours')",
        role="authenticated",
        user=USER,
    )
    database.run(f"INSERT INTO household_members VALUES ({q(home)}, {q(USER)})")
    database.run(
        f"UPDATE households SET name = 'Home', updated_at = now() WHERE id = {q(home)}",
        role="authenticated",
        user=USER,
    )

    assert database.run(f"SELECT name FROM households WHERE id = {q(home)}") == "Home"


def test_deleting_a_group_deletes_its_items(database, home):
    arrange(database, home, 0, [group("Spices", basic("Cumin")), group("Herbs")])

    database.run(
        f"DELETE FROM kitchen_basic_groups WHERE household_id = {q(home)} AND name = 'Spices'"
    )

    assert basic_names(database, home) == []


def test_an_item_cannot_sit_in_another_households_group(database, home):
    theirs = household(database, OTHER)
    their_group = group("Spices")
    arrange(database, theirs, 0, [their_group], user=OTHER)

    result = database.run(
        f"UPDATE kitchen_basics SET group_id = {q(their_group['id'])} WHERE household_id = {q(home)}",
        check=False,
    )

    assert "violates foreign key constraint" in result.stderr


def test_deleting_an_account_removes_its_groups_and_items(database):
    owner = str(uuid4())
    database.run(
        f"INSERT INTO auth.users VALUES ({q(owner)}); INSERT INTO profiles VALUES ({q(owner)});"
    )
    home = household(database, owner)
    arrange(database, home, 0, [group("Spices", basic("Cumin"))], user=owner)

    database.run(f"SELECT public.delete_account({q(owner)})", role="service_role")

    assert listed(database, home) == []
    assert basic_names(database, home) == []
