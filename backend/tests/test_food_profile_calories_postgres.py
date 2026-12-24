"""USDA calories, calorie estimates and food_facts against disposable PostgreSQL."""

# ruff: noqa: E501

from __future__ import annotations

import json
from decimal import Decimal

import pytest

from app.inventory.calories import cook_calories
from app.inventory.fact_estimates import needs_estimate
from tests.pg_support import (
    DSN,
    FOODS_MIGRATIONS,
    OTHER,
    USER,
    add_lot,
    disposable_database,
    household,
    lit,
    q,
)

pytestmark = pytest.mark.skipif(not DSN, reason="Requires disposable local PostgreSQL")
D = Decimal


@pytest.fixture(scope="module")
def database():
    yield from disposable_database(
        (
            *FOODS_MIGRATIONS,
            "20261108090000_add_food_profile_aliases.sql",
            "20261108090100_seed_food_profiles.sql",
            "20261116120000_add_food_profile_estimates.sql",
            "20261214160000_add_food_profile_calories.sql",
            "20261214160100_seed_food_profile_calories.sql",
        )
    )


def save_sql(food_id, profile_name, kcal=None, unit_grams=None, by="gemini-3.6-flash"):
    grams = None if unit_grams is None else json.dumps(unit_grams)
    return (
        f"SELECT public.save_food_profile_estimate({q(food_id)}, {lit(profile_name)}, "
        f"NULL, {lit(grams)}, {lit(kcal)}, {lit(by)});"
    )


def save(db, food_id, profile_name, kcal=None, unit_grams=None):
    return db.run(
        save_sql(food_id, profile_name, kcal, unit_grams), role="service_role"
    )


def facts_row(db, food_id):
    return db.json(f"SELECT row_to_json(f) FROM food_facts f WHERE id = {q(food_id)}")


def profile(db, key):
    return db.json(
        f"SELECT row_to_json(p) FROM food_profiles p WHERE profile_key = {q(key)}"
    )


def new_food(db, name, stock_base="g", member=USER, **kwargs):
    home = household(db, member)
    return add_lot(db, home, name, stock_base, 100, user=member, **kwargs)["food_id"]


def test_usda_profiles_carry_their_calories(database):
    food = new_food(database, "Basmati rice")
    row = facts_row(database, food)
    assert row["profile_key"] == "rice"
    assert row["profile_kcal_per_100g"] == 365
    assert row["profile_kcal_estimated"] is False
    assert (
        database.run("SELECT count(*) FROM food_profiles WHERE kcal_per_100g IS NULL")
        == "0"
    )


def test_an_estimate_fills_calories_once_and_is_labelled(database):
    food = new_food(database, "Abuela's mole")
    assert needs_estimate(facts_row(database, food))
    assert save(database, food, "mole sauce", 180, {"tbsp": 16}) == "mole sauce"
    row = facts_row(database, food)
    assert row["profile_kcal_per_100g"] == 180
    assert row["profile_kcal_estimated"] is True
    assert row["profile_kcal_estimated_at"] is not None
    assert not needs_estimate(row)

    other = new_food(database, "Mole sauce", member=OTHER)
    save(database, other, "mole sauce", 999)
    assert facts_row(database, other)["profile_kcal_per_100g"] == 180
    assert profile(database, "mole sauce")["kcal_estimated_by"] == "gemini-3.6-flash"


def test_a_profile_estimated_before_calories_gets_them_and_keeps_its_unit_facts(
    database,
):
    food = new_food(database, "Chamoy")
    database.run(
        "INSERT INTO food_profiles (profile_key, source, estimated_unit_grams, estimated_at, estimated_by)"
        " VALUES ('chamoy', 'llm', '{\"tbsp\": 18}', now(), 'gemini-3.6-flash');"
        "INSERT INTO food_profile_aliases VALUES ('chamoy', 'chamoy');"
    )
    row = facts_row(database, food)
    assert row["profile_estimated_at"] is not None
    assert needs_estimate(row)

    save(database, food, "chamoy", 120, {"tbsp": 99})
    row = facts_row(database, food)
    assert row["profile_kcal_per_100g"] == 120
    assert row["profile_unit_grams"] == {"tbsp": 18}


def test_sourced_calories_are_never_replaced_or_marked_asked(database):
    food = new_food(database, "Garlic", "each", each_label="head")
    save(database, food, "garlic", 999, {"head": 40})
    stored = profile(database, "garlic")
    assert stored["kcal_per_100g"] == 149
    assert stored["estimated_kcal_per_100g"] is None
    assert stored["kcal_estimated_at"] is None
    assert stored["estimated_unit_grams"] == {"head": 40}


def test_a_null_calorie_answer_still_marks_the_profile_asked(database):
    food = new_food(database, "Mystery paste")
    save(database, food, "mystery paste")
    row = facts_row(database, food)
    assert row["profile_kcal_per_100g"] is None
    assert row["profile_kcal_estimated"] is False
    assert not needs_estimate(row)


@pytest.mark.parametrize("kcal", ["-1", "1000.5", "'NaN'"])
def test_out_of_range_calories_are_rejected(database, kcal):
    food = new_food(database, f"Odd food {kcal}")
    result = database.run(
        f"SELECT public.save_food_profile_estimate({q(food)}, 'odd food', NULL, NULL, {kcal}::numeric, 'm');",
        role="service_role",
        check=False,
    )
    assert result.returncode != 0
    assert "check" in result.stderr.lower()


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_clients_cannot_save_estimates(database, role):
    food = new_food(database, f"Client food {role}")
    result = database.run(
        save_sql(food, "client food", 1), role=role, user=USER, check=False
    )
    assert result.returncode != 0
    assert "permission denied" in result.stderr


def test_a_cooks_calories_come_from_stored_profiles(database):
    rice = new_food(database, "White rice")
    mole = new_food(database, "Mole sauce")
    rows = {food_id: facts_row(database, food_id) for food_id in (rice, mole)}
    lines = [
        {
            "ingredient": "rice",
            "food_id": rice,
            "mode": "draw",
            "stock_amount": 200,
            "draws": [{"lot_id": "l", "amount": 200}],
            "shortfall": 0,
        },
        {
            "ingredient": "mole",
            "food_id": mole,
            "mode": "draw",
            "stock_amount": 50,
            "draws": [{"lot_id": "m", "amount": 50}],
            "shortfall": 0,
        },
    ]
    result = cook_calories(lines, rows)
    assert result.kcal == D(730) + D(90)
    assert result.estimated_foods == ("Mole sauce",)
