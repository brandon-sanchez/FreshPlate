"""Plan how much one cook takes from each food in stock.

A recipe lists ingredient lines in cooking units, and several lines can use the
same food (salt in the rub and again in the sauce). ``plan_cook`` groups the
lines by food, converts each with ``to_stock``, and folds them into one
``FoodPlan`` per food. A food plan holds the summed draw in the food's stock
base, rounded once, plus what the cook flow must show or ask about. Summing
before rounding keeps small per-line errors from adding up. The Small limit is
checked against the per-food total too, so three "1 tbsp salt" lines do not
each pass as a pinch. Once a food's ``Small`` lines pass the limit together,
each converts to its ``otherwise``.

The planner is pure: the caller supplies each food's facts and available stock,
and the plan reports shortfalls rather than refusing to cook.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import Literal
from uuid import UUID

from app.inventory.units import (
    Approximate,
    AskAtCook,
    AskReason,
    Conversion,
    Exact,
    FoodFacts,
    MeasuredUnit,
    Small,
    StockBase,
    pluralize,
    to_stock,
)

# Seasoning-sized totals at or under this many grams or millilitres per food
# are not drawn from stock or asked about. Grams and millilitres count alike.
_SMALL_LIMIT = Decimal(15)
# The precision a draw settles to before any whole-unit rounding.
_PRECISION: dict[StockBase, Decimal] = {
    "g": Decimal("0.1"),
    "ml": Decimal("0.1"),
    "each": Decimal("0.001"),
}
# Decimal places tried, in order, when showing a need in a rounding note.
_NOTE_PLACES = (Decimal("0.1"), Decimal("0.01"), Decimal("0.001"))


@dataclass(frozen=True)
class CookLine:
    """One recipe ingredient line, as recipe generation names it.

    Attributes:
        food_id: The food the line uses.
        amount: How much the recipe asks for, in ``unit``.
        unit: The recipe's unit as written, such as "tbsp" or "clove".
    """

    food_id: UUID
    amount: Decimal
    unit: str


@dataclass(frozen=True)
class FoodStock:
    """One food's unit facts and how much of it is available.

    Attributes:
        facts: The food's conversion facts.
        available: Unexpired, not depleted stock in the food's stock base.

    Raises:
        ValueError: On construction, when ``available`` is negative or not
            finite.
    """

    facts: FoodFacts
    available: Decimal

    def __post_init__(self) -> None:
        if not (self.available.is_finite() and self.available >= 0):
            raise ValueError(f"available must be finite and >= 0, got {self.available}")


@dataclass(frozen=True)
class LineAsk:
    """A line the cook flow asks about, with the recipe's own amount and unit.

    Attributes:
        line: The line's index in the lines passed to ``plan_cook``.
        amount: The recipe's amount for the line.
        unit: The recipe's unit for the line.
        reason: Why the line can't be converted, which decides the question.
    """

    line: int
    amount: Decimal
    unit: str
    reason: AskReason


CookLineMode = Literal["draw", "small", "ask"]
"""How a recipe line reaches stock: drawn, too small to draw, or asked about."""


@dataclass(frozen=True)
class LinePlan:
    """How one recipe line converted, as a cook event records it.

    Attributes:
        line: The line's index in the lines passed to ``plan_cook``.
        mode: ``draw`` when the line converted to a stock amount, ``small``
            when it is part of the food's seasoning total, or ``ask`` when
            the cook flow asks how much was used.
        stock_amount: For ``draw``, the line's amount in the food's stock
            base at the base's precision, before any whole-unit rounding.
            None otherwise.
    """

    line: int
    mode: CookLineMode
    stock_amount: Decimal | None


@dataclass(frozen=True)
class SmallTotal:
    """A food's seasoning-sized lines, summed. It is never drawn from stock.

    Attributes:
        amount: The summed amount. Grams and millilitres count alike.
        unit: The unit the lines share, or "ml" when they mix grams and
            millilitres.
    """

    amount: Decimal
    unit: MeasuredUnit


@dataclass(frozen=True)
class WholeUnitRounding:
    """A whole-unit food whose draw was rounded up from what the recipe needs.

    Attributes:
        needs: The unrounded amount the recipe needs, in whole units.
        note: The message the cook flow shows, such as
            "Uses 2 cans, recipe needs about 1.4".
    """

    needs: Decimal
    note: str


@dataclass(frozen=True)
class FoodPlan:
    """What one cook takes from one food, summed over the lines that use it.

    Attributes:
        food_id: The food.
        stock_base: The unit ``draw`` and ``shortfall`` are in.
        lines: Indexes of the lines that use this food, in recipe order.
        line_plans: How each of those lines converted, in the same order.
        draw: The amount to take from stock, rounded once. It is 0 when
            nothing is drawn.
        estimated: True when a profile estimate went into ``draw``, so the
            app shows it as "about".
        small: The seasoning total when the food's Small lines stay under the
            limit together, else None.
        asks: Lines the cook flow must ask about.
        rounding: Set when a whole-unit food's draw was rounded up.
        shortfall: How much of ``draw`` the available stock doesn't cover.
    """

    food_id: UUID
    stock_base: StockBase
    lines: tuple[int, ...]
    line_plans: tuple[LinePlan, ...]
    draw: Decimal
    estimated: bool
    small: SmallTotal | None
    asks: tuple[LineAsk, ...]
    rounding: WholeUnitRounding | None
    shortfall: Decimal


@dataclass(frozen=True)
class CookPlan:
    """The plan for a whole cook.

    Attributes:
        foods: One ``FoodPlan`` per food, ordered by the food's first line.
    """

    foods: tuple[FoodPlan, ...]


def plan_cook(lines: Sequence[CookLine], stock: Mapping[UUID, FoodStock]) -> CookPlan:
    """Plan the draw on each food for cooking ``lines`` against ``stock``.

    The plan reports shortfalls and questions. It never refuses to cook.

    Args:
        lines: The recipe's ingredient lines, in recipe order.
        stock: Each food's facts and available stock, by food id. Every food
            a line names must be present.

    Returns:
        One ``FoodPlan`` per food, ordered by the food's first line.

    Raises:
        ValueError: When a line names a food missing from ``stock``.
    """
    by_food: dict[UUID, list[int]] = {}
    for index, line in enumerate(lines):
        if line.food_id not in stock:
            raise ValueError(f"no stock given for food {line.food_id}")
        by_food.setdefault(line.food_id, []).append(index)
    return CookPlan(
        tuple(
            _plan_food(food_id, indices, lines, stock[food_id])
            for food_id, indices in by_food.items()
        )
    )


def round_to_stock_precision(amount: Decimal, base: StockBase) -> Decimal:
    """Round a stock amount to the precision a plan's draws use.

    Round available stock this way before comparing it with a draw. Otherwise
    205.55 g in stock falls short of a recipe that uses all of it, because
    the draw rounds to 205.6 g.
    """
    return amount.quantize(_PRECISION[base], ROUND_HALF_UP)


def _plan_food(
    food_id: UUID, indices: list[int], lines: Sequence[CookLine], stock: FoodStock
) -> FoodPlan:
    facts = stock.facts
    converted = [
        (index, to_stock(lines[index].amount, lines[index].unit, facts))
        for index in indices
    ]
    smalls = [
        conversion for _, conversion in converted if isinstance(conversion, Small)
    ]
    small_amount = sum((small.amount for small in smalls), Decimal(0))
    small = (
        SmallTotal(small_amount, _small_unit(smalls))
        if smalls and small_amount <= _SMALL_LIMIT
        else None
    )
    resolved = [
        (
            index,
            conversion.otherwise
            if isinstance(conversion, Small) and small is None
            else conversion,
        )
        for index, conversion in converted
    ]
    settled = [(i, c) for i, c in resolved if not isinstance(c, Small)]
    measured = [c for _, c in settled if isinstance(c, (Exact, Approximate))]
    need = sum((conversion.amount for conversion in measured), Decimal(0))
    draw, rounding = _round(need, facts)
    return FoodPlan(
        food_id=food_id,
        stock_base=facts.stock_base,
        lines=tuple(indices),
        line_plans=tuple(
            _line_plan(index, conversion, facts.stock_base)
            for index, conversion in resolved
        ),
        draw=draw,
        estimated=any(isinstance(c, Approximate) for c in measured),
        small=small,
        asks=tuple(
            LineAsk(index, lines[index].amount, lines[index].unit, conversion.reason)
            for index, conversion in settled
            if isinstance(conversion, AskAtCook)
        ),
        rounding=rounding,
        shortfall=max(Decimal(0), draw - stock.available),
    )


def _line_plan(index: int, conversion: Conversion, base: StockBase) -> LinePlan:
    if isinstance(conversion, Small):
        return LinePlan(index, "small", None)
    if isinstance(conversion, AskAtCook):
        return LinePlan(index, "ask", None)
    return LinePlan(index, "draw", round_to_stock_precision(conversion.amount, base))


def _small_unit(smalls: Sequence[Small]) -> MeasuredUnit:
    """Return the unit the Small lines agree on, ignoring "to taste", else ml."""
    units = {small.unit for small in smalls if small.amount}
    return units.pop() if len(units) == 1 else "ml"


def _round(need: Decimal, facts: FoodFacts) -> tuple[Decimal, WholeUnitRounding | None]:
    # Settling at the stock base's precision first absorbs Decimal division
    # noise, so an exact 6 that computes as 6.000...001 does not round up to 7.
    settled = round_to_stock_precision(need, facts.stock_base)
    if not facts.whole_units_only:
        return settled, None
    uses = settled.to_integral_value(ROUND_CEILING)
    if uses == settled:
        return uses, None
    note = f"Uses {_count(uses, facts)}, recipe needs about {_format_need(need)}"
    return uses, WholeUnitRounding(needs=need, note=note)


def _count(uses: Decimal, facts: FoodFacts) -> str:
    label = facts.each_label
    # The generic "each" label ("piece", "item") reads best as a bare number.
    if label is None or label == "each":
        return f"{uses}"
    return f"{uses} {label if uses == 1 else pluralize(label)}"


def _format_need(need: Decimal) -> str:
    # One decimal reads best ("about 1.4"), but a need that one decimal shows
    # as a whole number ("needs about 1" next to "Uses 2") gets more places.
    for places in _NOTE_PLACES:
        shown = need.quantize(places, ROUND_HALF_UP)
        if shown != shown.to_integral_value():
            break
    return f"{shown:f}"
