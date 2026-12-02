"""Decide what dish a recipe request asks for: its kind and any dish it names."""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any, Literal, NamedTuple

NAMED_DISH_WINS = True
"""Whether a dish the cook names is written and kept as asked.

When True, free text that names a dish, such as "lemon rice" or "apple
salad", gets that dish even when it is a side dish, a salad or a snack
rather than a full meal. When False, the named dish must still be a real
meal (or the snack or dessert the cook asked for). Every recipe is held to
a dish the cook names either way; this constant decides only whether that
dish must also pass the meal rule. It switches every place that decision
is made: the generator, the meal review's judge and the eval judge read
``DishRequest.rule``, and the meal review's code reads
``DishRequest.named_dish_wins`` to waive the portion check and the
judge's dish check.
"""

RequestedDish = Literal["meal", "snack", "dessert"]
"""The kind of dish a session asks for: a meal unless the cook asks for another."""

# Checked in order, so free text that asks for both gets a snack.
_DISH_WORDS: tuple[tuple[RequestedDish, re.Pattern[str]], ...] = (
    ("snack", re.compile(r"\bsnacks?\b", flags=re.IGNORECASE)),
    (
        "dessert",
        re.compile(
            r"\b(?:desserts?|sweets|sweet treats?|something sweet)\b",
            flags=re.IGNORECASE,
        ),
    ),
)
_MEAL_WORD = re.compile(
    r"\b(?:breakfast|brunch|lunch|dinner|supper|meal)s?\b", flags=re.IGNORECASE
)
_CLAUSE_BREAK = re.compile(r"[,.;:!?()]|\bthen\b", flags=re.IGNORECASE)
_NEGATION = re.compile(
    r"\b(?:no|not|without|skip|never|nothing|don[’']?t|doesn[’']?t)\b|-free\b",
    flags=re.IGNORECASE,
)


def requested_dish(preferences: Mapping[str, Any]) -> RequestedDish:
    """Return the kind of dish the session's answers ask for.

    The app's "Which meal?" answer (``preferences["meal"]``) decides when it
    is set: "Snack" is a snack, "Dessert" is a dessert and every other
    answer is a meal. Without it, the free-text answer
    (``preferences["occasion"]``) decides, and any doubt reads as a meal:
    text that names a meal ("dinner and dessert") is a meal, and a snack or
    dessert word counts only in a clause with no negation, so "no snack or
    dessert" and "skip dessert" are meals.
    """
    meal = preferences.get("meal")
    if isinstance(meal, str) and meal.strip():
        answer = meal.strip().casefold()
        return next((dish for dish, _ in _DISH_WORDS if dish == answer), "meal")
    occasion = preferences.get("occasion")
    if not isinstance(occasion, str) or _MEAL_WORD.search(occasion):
        return "meal"
    clauses = [
        clause
        for clause in _CLAUSE_BREAK.split(occasion)
        if not _NEGATION.search(clause)
    ]
    for dish, word in _DISH_WORDS:
        if any(word.search(clause) for clause in clauses):
            return dish
    return "meal"


class DishRequest(NamedTuple):
    """What a session asks the recipes to be.

    Attributes:
        kind: The kind of dish, from ``requested_dish``.
        named: The cook's free-text answer, which may name a dish, such as
            "chickpea curry", or may not, such as "date night". Only a
            model can tell, so the generator and the meal review decide.
            None when the cook wrote nothing.
    """

    kind: RequestedDish
    named: str | None

    @property
    def named_dish_wins(self) -> bool:
        """Return whether a dish the cook may have named overrides the kind's rule.

        True whenever ``named`` holds text and ``NAMED_DISH_WINS`` is set,
        because code can't tell a dish from an occasion. The meal review's
        judge says whether the words name a dish.
        """
        return NAMED_DISH_WINS and self.named is not None

    def rule(self) -> str | None:
        """Return the sentences that tell a model how to treat a named dish.

        The generator and the eval judge both read this text, so they hold
        recipes to the same rule. None when the cook wrote nothing.
        """
        if self.named is None:
            return None
        named = (
            f'The cook asked for "{self.named}". If those words name a dish, '
            "every recipe is that dish or a close version of it, never a "
            "different kind of dish."
        )
        if self.named_dish_wins:
            return (
                f"{named} The named dish wins over the {self.kind} rule: it is "
                f"written and accepted as asked even when it is not a full "
                f"{self.kind}, such as a side dish, a salad or a light bite, "
                "in a portion that suits that dish."
            )
        return f"{named} It must still be a real {self.kind} on its own."


def dish_request(preferences: Mapping[str, Any]) -> DishRequest:
    """Return the session's dish request from the cook's answers.

    The kind comes from ``requested_dish``. The free-text answer
    (``preferences["occasion"]``) is ``named``, with its whitespace
    collapsed, when it holds any text.
    """
    occasion = preferences.get("occasion")
    named = " ".join(occasion.split()) if isinstance(occasion, str) else ""
    return DishRequest(requested_dish(preferences), named or None)
