"""Keep a batch of separately generated recipes from repeating one dish.

Each recipe in a batch comes from its own provider call, and the calls can't
see each other. Three rules keep the batch varied: every call gets a different
direction (a lead ingredient and a dish format), directions spread the
kitchen's meat or seafood (for a meal with no named dish) and its expiring
foods across the batch, and a title that names the same dish as an earlier
one in the batch is dropped.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Mapping, Sequence
from itertools import product
from typing import NamedTuple

from app.ai.agents.dish import RequestedDish
from app.ai.agents.models import Recipe
from app.ai.agents.state import UsableItem

# Category names come from the food_categories seed in
# supabase/migrations/20260329180000_create_inventory_tables.sql.
MAIN_COMPONENT_CATEGORIES = frozenset({"meat & seafood"})
CONDIMENT_AND_DRINK_CATEGORIES = frozenset({"condiments", "beverages"})
"""Categories whose foods never lead a dish or count toward a meal's main."""


class _DirectionStyle(NamedTuple):
    """Which foods lead and which formats a kind of dish cycles through."""

    lead_first: frozenset[str]
    never_lead: frozenset[str]
    formats: tuple[str, ...]


_STYLES: Mapping[RequestedDish, _DirectionStyle] = {
    "meal": _DirectionStyle(
        lead_first=MAIN_COMPONENT_CATEGORIES,
        never_lead=CONDIMENT_AND_DRINK_CATEGORIES | {"snacks"},
        formats=(
            "a skillet, sauté or stir-fry cooked on the stovetop",
            "a pasta, rice, grain or noodle dish",
            "a soup, stew, curry or braise",
            "a roast, bake or sheet-pan dinner from the oven",
            "a hearty salad, grain bowl, wrap or sandwich",
            "a hash, frittata, fritter or savory pancake",
        ),
    ),
    "snack": _DirectionStyle(
        lead_first=frozenset(),
        never_lead=CONDIMENT_AND_DRINK_CATEGORIES,
        formats=(
            "a dip or spread with something to scoop it",
            "a no-cook bite or plate, such as fruit with nut butter",
            "a toast, cracker or small sandwich",
            "a quick warm bite from the stovetop or oven",
        ),
    ),
    "dessert": _DirectionStyle(
        lead_first=frozenset(),
        never_lead=CONDIMENT_AND_DRINK_CATEGORIES | MAIN_COMPONENT_CATEGORIES,
        formats=(
            "a baked dessert, such as a crumble, cake or cookies",
            "a no-bake dessert, such as a parfait, pudding or mousse",
            "a warm fruit dessert with a topping, such as a crisp or cobbler",
            "a chilled or frozen treat",
        ),
    ),
}
_NAMED_DISH_TAKES = (
    "the classic version",
    "a quicker, simpler version",
    "a version cooked another way, such as baked instead of pan-cooked",
    "a heartier version that uses more of the kitchen's foods",
    "a lighter, fresher version",
)
"""Ways to vary a named dish across a batch without changing the dish."""
_DIRECTION_HEADING = (
    "Direction for this recipe (separate requests write the other options at "
    "the same time, each with a different direction):"
)
_TITLE_LINKING_WORDS = frozenset(
    {"a", "an", "and", "the", "with", "over", "on", "in", "of", "for", "plus"}
)
_TITLE_WORD = re.compile(r"[^\W_]+", flags=re.UNICODE)
_SAME_DISH_WORD_OVERLAP = 0.75


def recipe_directions(
    usable_items: Sequence[UsableItem],
    count: int,
    *,
    offset: int = 0,
    dish: RequestedDish = "meal",
    named_dish: bool = False,
) -> list[str]:
    """Return one prompt direction per call, each with its own lead and format.

    Each kind of dish has its own formats and lead rules. For a meal, meat
    and seafood lead first, then the other foods, and condiments, drinks
    and snacks never lead. For a snack, any food except condiments and
    drinks can lead. For a dessert, any food except meat, seafood,
    condiments and drinks can lead. Leads keep the inventory's order, which
    puts expiring foods first, and every food can lead in a kitchen with no
    other lead. Leads and formats repeat only when ``count`` is larger than the
    kitchen's leads or the formats. Each direction lets the model change the
    format, then the lead, because a lead such as garlic can't carry every
    format.

    Each direction also pairs its lead with the foods it should feature,
    because a call told only to prefer expiring foods puts the same two in
    every recipe. For a meal with no named dish, it names the one meat or
    seafood the recipe may use: the lead itself, or one that rotates
    through the kitchen's meats and seafood and none. Each direction names
    one expiring food to use up when one is left, rotating through the
    expiring foods that aren't meat, seafood or the lead, and leaves the
    rest to the other options. No pairing repeats until every pairing the
    leads allow has had a turn, so a batch and its refills use up expiring
    foods without repeating one pairing.

    With ``named_dish``, the cook's words may name a dish, and the shared
    prompt's dish rule says how to treat it. A format would pull a slot
    away from that dish, such as a salad for "chickpea curry", so each slot
    gets a take on the named dish instead and uses its format only when the
    words name no dish. The lead becomes optional, and no slot may change
    the dish.

    Args:
        usable_items: The foods the batch may use, in analysis order.
        count: How many directions to return. Zero returns an empty list.
        offset: How many directions to skip in the lead and format cycles,
            so a later batch from the same kitchen starts elsewhere.
        dish: The kind of dish the session asks for.
        named_dish: Whether the cook wrote words that may name a dish.
    """
    style = _STYLES[dish]
    leads = _lead_names(usable_items, style)
    formats = style.formats
    proteins = (
        _names_in(usable_items, MAIN_COMPONENT_CATEGORIES)
        if dish == "meal" and not named_dish
        else []
    )
    expiring = [
        item["name"]
        for item in usable_items
        if item["is_expiring"]
        and _category(item) not in style.never_lead
        and item["name"] not in proteins
    ]
    directions: list[str] = []
    pairings = _pairings(leads, proteins, expiring, offset + count)
    for position in range(offset, offset + count):
        lead = leads[position % len(leads)]
        format_ = formats[position % len(formats)]
        pairing = _pairing_lines(lead, proteins, pairings[position], expiring)
        if named_dish:
            take = _NAMED_DISH_TAKES[position % len(_NAMED_DISH_TAKES)]
            lines = (
                f"- Dish: if the cook's words name a dish, write {take} of "
                "that dish. Otherwise write a dish in this format: "
                f"{format_}.",
                f"- Lead ingredient: {lead}, if it suits the dish.",
                *pairing,
                "If the kitchen can't make this direction, change the take or "
                "format first, then the lead, but never the dish the cook "
                "named.",
            )
        else:
            lines = (
                f"- Lead ingredient: {lead}. Make it the star of the dish.",
                f"- Format: {format_}.",
                *pairing,
                f"If the kitchen can't make this direction into a real {dish}, "
                "change the format first, then the lead.",
            )
        directions.append("\n".join((_DIRECTION_HEADING, *lines)))
    return directions


def title_key(title: str) -> str:
    """Return a title case-folded with its whitespace collapsed.

    The feed compares titles in this form to tell whether a recipe repeats
    one it already showed.
    """
    return " ".join(title.casefold().split())


def drop_near_duplicate_titles(recipes: Sequence[Recipe]) -> list[Recipe]:
    """Return ``recipes`` without any whose title repeats an earlier dish.

    A title's content words are its words, case-folded, with a trailing
    plural "s" removed and linking words such as "with" and "over" left out.
    A recipe is dropped when at least three quarters of the words in its
    title and an earlier kept title together appear in both. The earlier
    recipe is kept. Titles are compared within ``recipes`` only.
    """
    kept: list[Recipe] = []
    kept_words: list[frozenset[str]] = []
    for recipe in recipes:
        words = _title_words(recipe.title)
        if any(_same_dish(words, earlier) for earlier in kept_words):
            continue
        kept.append(recipe)
        kept_words.append(words)
    return kept


class _Pairing(NamedTuple):
    """The meat or seafood and the expiring food one slot features.

    Either is None when the slot features none: a meatless dish, or a
    kitchen with no expiring food other than the lead.
    """

    meat: str | None
    food: str | None


def _pairings(
    leads: Sequence[str],
    proteins: Sequence[str],
    expiring: Sequence[str],
    end: int,
) -> list[_Pairing]:
    """Return the pairing of each slot from the first one up to ``end``.

    Each slot takes the pairing used least so far, then the meat and the
    expiring food used least, so no pairing repeats until every one the
    leads allow has had a turn. A meat or seafood lead is its slot's meat,
    and with ``proteins`` a slot may also have none. Slots are replayed
    from the first, so a refill's directions continue the earlier pages'.
    """
    pairs: Counter[_Pairing] = Counter()
    meats: Counter[str | None] = Counter()
    foods: Counter[str | None] = Counter()
    chosen: list[_Pairing] = []
    for position in range(end):
        lead = leads[position % len(leads)]
        meat_options: list[str | None] = (
            [lead] if lead in proteins else [*proteins, None]
        )
        food_options: list[str | None] = [
            name for name in expiring if name != lead
        ] or [None]
        pairing = min(
            (_Pairing(*pair) for pair in product(meat_options, food_options)),
            key=lambda pair: (pairs[pair], meats[pair.meat], foods[pair.food]),
        )
        pairs[pairing] += 1
        meats[pairing.meat] += 1
        foods[pairing.food] += 1
        chosen.append(pairing)
    return chosen


def _pairing_lines(
    lead: str,
    proteins: Sequence[str],
    pairing: _Pairing,
    expiring: Sequence[str],
) -> list[str]:
    """Return the direction lines that name a slot's meat and expiring food."""
    lines = [] if not proteins else [_meat_line(lead, proteins, pairing.meat)]
    if pairing.food is not None:
        lines.append(_use_up_line(lead, pairing.food, expiring))
    return lines


def _meat_line(lead: str, proteins: Sequence[str], meat: str | None) -> str:
    if meat is None:
        return "- Meat and seafood: none. Make this one without meat or fish."
    if meat != lead:
        return f"- Meat and seafood: only {meat}, if it suits the dish."
    others = [name for name in proteins if name != meat]
    leave = f" Leave {', '.join(others)} to the other options." if others else ""
    return f"- Meat and seafood: only {lead}.{leave}"


def _use_up_line(lead: str, food: str, expiring: Sequence[str]) -> str:
    line = f"- Expiring food to use up: {food}, if it suits the dish."
    rest = [name for name in expiring if name not in (food, lead)]
    if rest:
        line += (
            f" Leave the other expiring foods ({', '.join(rest)}) to the other "
            "options unless this dish needs them."
        )
    return line


def _category(item: UsableItem) -> str:
    return str(item["food"].get("category") or "").strip().casefold()


def _names_in(
    usable_items: Sequence[UsableItem], categories: frozenset[str]
) -> list[str]:
    return [item["name"] for item in usable_items if _category(item) in categories]


def _lead_names(
    usable_items: Sequence[UsableItem], style: _DirectionStyle
) -> list[str]:
    first: list[str] = []
    others: list[str] = []
    for item in usable_items:
        category = _category(item)
        if category in style.lead_first:
            first.append(item["name"])
        elif category not in style.never_lead:
            others.append(item["name"])
    return first + others or [item["name"] for item in usable_items]


def _title_words(title: str) -> frozenset[str]:
    words = (_singular(word) for word in _TITLE_WORD.findall(title.casefold()))
    return frozenset(word for word in words if word not in _TITLE_LINKING_WORDS)


def _singular(word: str) -> str:
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def _same_dish(first: frozenset[str], second: frozenset[str]) -> bool:
    combined = first | second
    if not combined:
        return True
    return len(first & second) / len(combined) >= _SAME_DISH_WORD_OVERLAP
