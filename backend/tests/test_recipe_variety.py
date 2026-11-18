"""A batch and its refills spread the kitchen's meats and expiring foods."""

from __future__ import annotations

import re
from collections import Counter
from datetime import date, timedelta

from app.ai.agents.diversity import recipe_directions
from app.ai.agents.nodes import analyze_inventory
from tests.recipe_fakes import NO_BASICS

TODAY = date(2026, 11, 17)
_BATCH = 5
_PAGES = 3


def _food(name: str, category: str, expires_in: int | None = None) -> dict:
    food = {
        "id": name.lower().replace(" ", "-"),
        "name": name,
        "available": 500,
        "stock_base": "g",
        "category": category,
    }
    if expires_in is not None:
        food["next_expiry"] = (TODAY + timedelta(days=expires_in)).isoformat()
    return food


# The demo kitchen's shape: chicken thighs and spinach expire first.
KITCHEN = [
    _food("Chicken thighs", "Meat & Seafood", 2),
    _food("Ground beef", "Meat & Seafood", 40),
    _food("Salmon fillets", "Meat & Seafood", 90),
    _food("Baby spinach", "Produce", 1),
    _food("Greek yogurt", "Dairy & Eggs", 2),
    _food("Broccoli", "Produce", 4),
    _food("Jasmine rice", "Grains & Bread", 365),
    _food("Carrots", "Produce", 18),
    _food("Soy sauce", "Condiments", 240),
]
MEATS = ("Chicken thighs", "Ground beef", "Salmon fillets")


def _feed_directions() -> list[str]:
    """Return the directions of a first page and two refills, as the feed asks."""
    items = analyze_inventory(
        {"kitchen_basics": NO_BASICS, "inventory": KITCHEN}, today=TODAY
    )["usable_items"]
    return [
        direction
        for page in range(_PAGES)
        for direction in recipe_directions(items, _BATCH, offset=page * _BATCH)
    ]


def _featured(direction: str) -> tuple[str | None, str | None]:
    """Return the meat and the expiring food a direction features."""
    lead = re.search(r"Lead ingredient: (.+?)\. ", direction)[1]
    meat = re.search(r"Meat and seafood: only (.+?)[,.]", direction)
    use_up = re.search(r"Expiring food to use up: (.+?),", direction)
    return (
        lead if lead in MEATS else meat and meat[1],
        use_up and use_up[1],
    )


def test_pairings_spread_across_a_page_and_its_refills() -> None:
    pairs = [_featured(direction) for direction in _feed_directions()]

    # Twelve pairings exist (three meats or none, times three expiring
    # foods), so fifteen slots must repeat a few, but never a pairing twice
    # before the second refill.
    assert len(set(pairs[: 2 * _BATCH])) == 2 * _BATCH
    assert max(Counter(pairs).values()) <= 2
    assert pairs.count(("Chicken thighs", "Baby spinach")) <= 2


def test_a_page_never_repeats_a_meat_or_an_expiring_food_twice_in_a_row() -> None:
    pairs = [_featured(direction) for direction in _feed_directions()[:_BATCH]]

    assert all(a != b for (a, _), (b, _) in zip(pairs, pairs[1:]))
    assert all(a != b for (_, a), (_, b) in zip(pairs, pairs[1:]))


def test_every_meat_and_meatless_dish_gets_a_turn() -> None:
    meats = Counter(_featured(direction)[0] for direction in _feed_directions())

    assert set(meats) == {*MEATS, None}
    assert max(meats.values()) <= 5


def test_every_expiring_food_is_assigned_to_some_recipe() -> None:
    directions = _feed_directions()

    assigned = {_featured(direction)[1] for direction in directions}
    assert {"Baby spinach", "Greek yogurt", "Broccoli"} <= assigned


def test_a_meat_led_recipe_leaves_the_other_meats_to_other_options() -> None:
    first = _feed_directions()[0]

    assert "Lead ingredient: Chicken thighs." in first
    assert "Meat and seafood: only Chicken thighs." in first
    assert "Leave Ground beef, Salmon fillets to the other options." in first


def test_a_named_dish_gets_no_meat_assignment() -> None:
    items = analyze_inventory(
        {"kitchen_basics": NO_BASICS, "inventory": KITCHEN}, today=TODAY
    )["usable_items"]

    directions = recipe_directions(items, _BATCH, named_dish=True)

    assert not any("Meat and seafood" in direction for direction in directions)
    assert all("Expiring food to use up" in direction for direction in directions)
