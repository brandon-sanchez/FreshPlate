"""Starting spice groups for new and existing households, on disposable PostgreSQL."""

# ruff: noqa: E501

from __future__ import annotations

import json
from uuid import uuid4

import pytest

from app.ai.eval.cases import DEFAULT_KITCHEN_BASICS
from tests.pg_support import (
    BASIC_GROUPS_MIGRATION,
    DSN,
    KITCHEN_BASICS_MIGRATIONS,
    SEED_BASIC_GROUPS_MIGRATION,
    UNGROUPED_BASICS_MIGRATIONS,
    USER,
    disposable_database,
    household,
    q,
    while_holding,
)

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")

STARTING_GROUPS = {
    "Everyday spices": [
        "Garlic powder", "Cumin", "Paprika", "Onion powder", "Chili powder",
        "Red pepper flakes", "Cayenne", "Smoked paprika",
    ],
    "Dried herbs": [
        "Oregano", "Thyme", "Bay leaves", "Dried basil", "Rosemary", "Dried parsley",
        "Italian seasoning",
    ],
    "Sauces and staples": [
        "Soy sauce", "Vinegar", "Worcestershire", "Dijon mustard", "Honey", "Sugar",
        "Flour", "Cornstarch",
    ],
    "Warm spices": ["Cinnamon", "Nutmeg", "Ground ginger", "Allspice"],
    "Always on hand": ["Salt", "Black pepper", "Neutral oil", "Olive oil", "Water"],
}  # fmt: skip
STARTING_NAMES = [name for names in STARTING_GROUPS.values() for name in names]


def listed(db, home) -> dict[str, list[str]]:
    return {name: [b["name"] for b in basics] for name, basics in _rows(db, home)}


def on_hand(db, home) -> set[str]:
    return {b["name"] for _, basics in _rows(db, home) for b in basics if b["on_hand"]}


def _rows(db, home) -> list:
    return db.json(
        f"""
        SELECT coalesce(json_agg(json_build_array(g.name, (
            SELECT coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'on_hand', b.on_hand)
                ORDER BY b.position), '[]')
            FROM kitchen_basics b WHERE b.group_id = g.id)) ORDER BY g.position), '[]')
        FROM kitchen_basic_groups g WHERE g.household_id = {q(home)}
        """
    )


def arrange(db, home, groups: list[dict]) -> str:
    return db.run(
        f"SELECT public.arrange_kitchen_basics({q(home)}, "
        f"(SELECT kitchen_basics_revision FROM households WHERE id = {q(home)}), "
        f"{q(json.dumps(groups))}::jsonb)",
        role="authenticated",
        user=USER,
    )


def group(name: str, *names: str, ticked: bool = False) -> dict:
    return {
        "id": str(uuid4()),
        "name": name,
        "basics": [{"id": str(uuid4()), "name": n, "on_hand": ticked} for n in names],
    }


@pytest.fixture(scope="module")
def seeded():
    yield from disposable_database(KITCHEN_BASICS_MIGRATIONS)


@pytest.fixture
def before_seeding():
    yield from disposable_database((*UNGROUPED_BASICS_MIGRATIONS, BASIC_GROUPS_MIGRATION))


def seed(db) -> None:
    db.apply((SEED_BASIC_GROUPS_MIGRATION,))


def test_a_new_household_starts_with_the_groups_and_five_items_ticked(seeded):
    home = household(seeded)

    assert listed(seeded, home) == STARTING_GROUPS
    assert list(listed(seeded, home)) == list(STARTING_GROUPS)
    assert on_hand(seeded, home) == set(STARTING_GROUPS["Always on hand"])


def test_eval_kitchens_have_what_a_new_household_has_on_hand(seeded):
    home = household(seeded)

    assert on_hand(seeded, home) == set(DEFAULT_KITCHEN_BASICS.names)


def test_an_untouched_household_keeps_its_ticks_and_gains_the_rest_unticked(before_seeding):
    db = before_seeding
    home = household(db)

    seed(db)

    assert listed(db, home) == STARTING_GROUPS
    assert on_hand(db, home) == set(STARTING_GROUPS["Always on hand"])


def test_basics_the_household_added_keep_their_row_and_tick(before_seeding):
    db = before_seeding
    home = household(db)
    db.run(
        "INSERT INTO kitchen_basics (household_id, name) VALUES "
        f"({q(home)}, 'cumin'), ({q(home)}, 'Sumac'), ({q(home)}, 'Aleppo pepper')"
    )
    ids = f"SELECT json_object_agg(name, id) FROM kitchen_basics WHERE household_id = {q(home)}"
    before = db.json(ids)

    seed(db)

    after = db.json(ids)
    assert {name: after[name] for name in before} == before
    groups = listed(db, home)
    assert groups.pop("Other") == ["Aleppo pepper", "Sumac"]
    assert groups["Everyday spices"][:3] == ["Garlic powder", "cumin", "Paprika"]
    assert on_hand(db, home) == set(before)


def test_a_default_the_household_removed_comes_back_unticked(before_seeding):
    db = before_seeding
    home = household(db)
    db.run(f"DELETE FROM kitchen_basics WHERE household_id = {q(home)} AND name = 'Water'")

    seed(db)

    assert "Water" in listed(db, home)["Always on hand"]
    assert "Water" not in on_hand(db, home)


def test_groups_the_household_made_are_kept_and_filled(before_seeding):
    db = before_seeding
    home = household(db)
    arrange(
        db,
        home,
        [group("other", "Sumac"), group("DRIED HERBS", "Mint", "Oregano"), group("Mine", "Cumin")],
    )
    db.run(f"INSERT INTO kitchen_basics (household_id, name) VALUES ({q(home)}, 'Dukkah')")

    seed(db)

    groups = listed(db, home)
    assert list(groups) == [
        "other", "DRIED HERBS", "Mine",
        "Everyday spices", "Sauces and staples", "Warm spices", "Always on hand",
    ]  # fmt: skip
    assert groups["other"] == ["Sumac", "Dukkah"]
    assert groups["DRIED HERBS"][:3] == ["Mint", "Oregano", "Thyme"]
    assert groups["Mine"] == ["Cumin"]
    assert "Cumin" not in groups["Everyday spices"]
    assert on_hand(db, home) == {"Dukkah"}


@pytest.mark.parametrize("groups", [1, 28, 30])
def test_a_household_near_its_limits_keeps_everything_and_stays_within_them(
    before_seeding, groups
):
    db = before_seeding
    home = household(db)
    items = [f"Spice {n}" for n in range(190)]
    arrange(
        db,
        home,
        [group("Full", *items), *(group(f"Group {n}") for n in range(groups - 1))],
    )
    db.run(f"INSERT INTO kitchen_basics (household_id, name) VALUES ({q(home)}, 'Dukkah')")

    seed(db)

    after = listed(db, home)
    names = [name for basics in after.values() for name in basics]
    assert after["Full"][:190] == items
    assert "Dukkah" in names
    assert len(names) <= 200
    assert len(after) <= 30


def test_thirty_custom_basics_all_stay_on_hand(before_seeding):
    db = before_seeding
    home = household(db)
    db.run(
        "INSERT INTO kitchen_basics (household_id, name) "
        f"SELECT {q(home)}, 'Spice ' || n FROM generate_series(1, 25) n"
    )

    seed(db)

    assert len(on_hand(db, home)) == 30
    assert len(listed(db, home)["Other"]) == 25


def test_a_household_created_while_seeding_runs_is_seeded_too(before_seeding):
    db = before_seeding
    home = str(uuid4())

    while_holding(
        db,
        f"INSERT INTO households (id, created_by) VALUES ({q(home)}, {q(USER)});",
        lambda: seed(db),
    )

    assert listed(db, home) == STARTING_GROUPS
    assert on_hand(db, home) == set(STARTING_GROUPS["Always on hand"])


def test_a_seeded_list_can_be_saved_but_not_from_a_list_read_before_seeding(before_seeding):
    db = before_seeding
    home = household(db)

    seed(db)

    stale = db.run(
        f"SELECT public.arrange_kitchen_basics({q(home)}, 0, '[]')",
        role="authenticated",
        user=USER,
        check=False,
    )
    assert "KITCHEN_BASICS_CHANGED" in stale.stderr
    ids = db.json(
        f"SELECT json_object_agg(name, id) FROM kitchen_basic_groups WHERE household_id = {q(home)}"
    )
    arrange(
        db, home, [{"id": ids[name], "name": name, "basics": basics} for name, basics in _rows(db, home)]
    )
    assert listed(db, home) == STARTING_GROUPS


def test_every_item_needs_a_group(seeded):
    home = household(seeded)

    result = seeded.run(
        f"INSERT INTO kitchen_basics (household_id, name) VALUES ({q(home)}, 'Sumac')",
        check=False,
    )

    assert "violates not-null constraint" in result.stderr


def test_clients_cannot_call_the_seeding_functions(seeded):
    for sql in (
        "SELECT * FROM public.default_kitchen_basics()",
        "SELECT public.seed_kitchen_basics()",
    ):
        result = seeded.run(sql, role="authenticated", user=USER, check=False)
        assert "permission denied" in result.stderr
