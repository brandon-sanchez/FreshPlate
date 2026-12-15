"""Structured recipe models exchanged with the generation provider."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    create_model,
    field_validator,
    model_validator,
)


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


def _whole_minutes(value: Any) -> Any:
    """Round a time to whole minutes, and read a time of zero or less as None.

    Provider output is validated one batch at a time, so a single "0 minutes"
    for a plating step would otherwise reject every recipe in the batch.
    Non-numbers pass through for Pydantic to reject.
    """
    if isinstance(value, bool) or not isinstance(value, int | float):
        return value
    if not math.isfinite(value):
        return value
    minutes = round(value)
    return minutes if minutes > 0 else None


_OptionalText = Annotated[str | None, AfterValidator(_blank_to_none)]
_OptionalMinutes = Annotated[int | None, BeforeValidator(_whole_minutes)]
_Minutes = Annotated[int, BeforeValidator(_whole_minutes)]

StepsStatus = Literal["pending", "ready", "failed"]
"""Whether a recipe's steps are written.

- ``pending``: the steps are not written yet. Writing them is safe to ask
  for again.
- ``ready``: the recipe holds its steps and equipment.
- ``failed``: the last attempt to write the steps failed or its steps were
  rejected. A later attempt may still succeed.
"""


class RecipeIngredient(BaseModel):
    """One recipe ingredient and its optional tracked-inventory mapping.

    Attributes:
        name: The ingredient as the cook calls it, such as "Garlic".
        inventory_item_id: The food the ingredient draws on. None means a
            kitchen basic, which is always on hand, is never deducted, and
            counts toward no food's stock (see ``KitchenBasics.supplies``).
        use_amount: The amount in ``unit``, which the cook flow converts into
            the food's stock unit for deduction. None only in recipes that
            the quality check rejects.
        unit: The unit of ``use_amount``, one of the food's convertible units.
        prep: How the ingredient is prepared, such as "minced" or "peeled and
            cut into 1/4-inch dice". None when it needs no preparation, and
            in string-step recipes.
        display_amount: The amount as a cook says it, without the ingredient
            name, such as "3 cloves" or "1 cup (200 g)". None in string-step
            recipes, and the app then formats ``use_amount``.
    """

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1)
    inventory_item_id: str | None = None
    use_amount: float | None = None
    unit: str = Field(min_length=1)
    prep: _OptionalText = None
    display_amount: _OptionalText = None

    @field_validator("name", "unit")
    @classmethod
    def reject_blank_text(cls, value: str) -> str:
        """Keep structured ingredient labels useful to the UI and checks."""
        if not value.strip():
            raise ValueError("Ingredient text must not be blank")
        return value.strip()

    @field_validator("use_amount")
    @classmethod
    def require_finite_amount(cls, value: float | None) -> float | None:
        """Prevent NaN and infinity from crossing the provider seam."""
        if value is not None and not math.isfinite(value):
            raise ValueError("Ingredient amount must be finite")
        return value


class RecipeStep(BaseModel):
    """One stage of a recipe's method.

    Steps are flat. ``phase`` labels the component a step works on without
    grouping steps, so a recipe whose components interleave keeps its true
    cooking order.

    Attributes:
        phase: The meal component the stage works on, such as "Rice" or
            "Finish". None for a dish with one component, and in string-step
            recipes.
        instruction: What to do, as a short action heading, a newline, then
            one to three sentences. In a string-step recipe, the whole step
            text.
        doneness_cue: A sentence on what the cook sees, smells or tests to
            know the stage is done, such as "Ready when the edges are set but
            the center still wobbles." None when the stage has no endpoint,
            such as plating.
        minutes: About how long the stage takes, in whole minutes. None when
            the stage is untimed.
        why: A few words on why the stage matters, when the reason changes
            the result. None otherwise.
        uses: The ``inventory_item_id`` of each recipe ingredient the stage
            uses, in the order it uses them. Empty for stages that add no
            ingredient, and in string-step recipes.
    """

    model_config = ConfigDict(extra="forbid")

    phase: _OptionalText = None
    instruction: str = Field(min_length=1)
    doneness_cue: _OptionalText = None
    minutes: _OptionalMinutes = None
    why: _OptionalText = None
    uses: list[str] = Field(default_factory=list)

    @model_validator(mode="before")
    @classmethod
    def read_string_step(cls, data: Any) -> Any:
        """Read a string-step recipe's plain text step as its instruction."""
        return {"instruction": data} if isinstance(data, str) else data

    @field_validator("instruction")
    @classmethod
    def reject_blank_instruction(cls, value: str) -> str:
        """Require every step to contain usable instructions."""
        if not value.strip():
            raise ValueError("Recipe steps must not be blank")
        return value.strip()


class Recipe(BaseModel):
    """A generated recipe before it receives a persistent recipe identity.

    A recipe is generated in two calls. The first writes the card: the
    title, headnote, times, servings and ingredients. The second writes the
    steps and equipment, and until it has, ``steps_status`` says so and both
    lists are empty.

    A string-step recipe stores each step as plain text and has no headnote,
    times, equipment, prep or spoken amounts. It still validates: each string
    becomes a step holding only its instruction, and the other fields are
    empty.

    Attributes:
        title: The dish's name.
        headnote: One or two sentences on what the dish is and why it works.
            None in string-step recipes.
        cook_time_minutes: Minutes from start to plate. A generated recipe
            omits it, and validation copies ``total_minutes`` into it.
        servings: How many people the recipe feeds.
        active_minutes: Hands-on minutes. None in string-step recipes.
        total_minutes: Minutes from start to plate, including rests,
            preheating and resting rice. None in string-step recipes.
        equipment: The pans, tools and appliances the method needs. Empty
            until the steps are ready.
        ingredients: The ingredients, in the order the method first uses
            them once the steps are ready.
        steps: The method, one stage per step. Empty unless ``steps_status``
            is ``ready``.
        steps_status: Whether the steps are written. A stored recipe without
            the field is ``ready``.

    Raises:
        pydantic.ValidationError: On construction, when a ``ready`` recipe
            has no steps or a ``pending`` or ``failed`` one has any.
    """

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    headnote: _OptionalText = None
    cook_time_minutes: int = Field(gt=0)
    servings: int = Field(gt=0)
    active_minutes: _OptionalMinutes = None
    total_minutes: _OptionalMinutes = None
    equipment: list[str] = Field(default_factory=list)
    ingredients: list[RecipeIngredient] = Field(min_length=1)
    steps: list[RecipeStep] = Field(default_factory=list)
    steps_status: StepsStatus = "ready"

    @model_validator(mode="after")
    def match_steps_to_status(self) -> Recipe:
        """Require steps exactly when the recipe says they are ready."""
        if (self.steps_status == "ready") != bool(self.steps):
            raise ValueError(
                "A ready recipe needs steps, and a pending or failed one has none"
            )
        return self

    @model_validator(mode="before")
    @classmethod
    def copy_total_into_cook_time(cls, data: Any) -> Any:
        """Fill ``cook_time_minutes`` from ``total_minutes`` when it is missing.

        A generated recipe states only ``total_minutes``.
        """
        if isinstance(data, Mapping) and data.get("cook_time_minutes") is None:
            total = _whole_minutes(data.get("total_minutes"))
            if total is not None:
                return {**data, "cook_time_minutes": total}
        return data

    @field_validator("title")
    @classmethod
    def reject_blank_title(cls, value: str) -> str:
        """Require a visible recipe title."""
        if not value.strip():
            raise ValueError("Recipe title must not be blank")
        return value.strip()

    @field_validator("equipment")
    @classmethod
    def drop_blank_equipment(cls, value: list[str]) -> list[str]:
        """Keep only named pieces of equipment."""
        return [item.strip() for item in value if item.strip()]


class RecipeCard(BaseModel):
    """What a recipe's first generation call writes: the card, without steps.

    It holds everything a feed card shows and the meal review reads.

    Attributes:
        main_component: The food the dish is built on. The model writes it
            first so it settles the dish before naming it. It is not kept.
        title: The dish's name.
        headnote: One or two sentences on what the dish is and why it works.
        servings: How many people the recipe feeds.
        active_minutes: Hands-on minutes.
        total_minutes: Minutes from start to plate.
        ingredients: Every ingredient the method uses.
    """

    model_config = ConfigDict(extra="forbid")

    main_component: _OptionalText = None
    title: str = Field(min_length=1)
    headnote: _OptionalText = None
    servings: int = Field(gt=0)
    active_minutes: _OptionalMinutes = None
    total_minutes: _Minutes = Field(gt=0)
    ingredients: list[RecipeIngredient] = Field(min_length=1)

    @field_validator("title")
    @classmethod
    def reject_blank_title(cls, value: str) -> str:
        """Require a visible recipe title."""
        if not value.strip():
            raise ValueError("Recipe title must not be blank")
        return value.strip()

    def pending_recipe(self) -> Recipe:
        """Return the card as a recipe whose steps are pending."""
        return Recipe(
            title=self.title,
            headnote=self.headnote,
            cook_time_minutes=self.total_minutes,
            servings=self.servings,
            active_minutes=self.active_minutes,
            total_minutes=self.total_minutes,
            ingredients=self.ingredients,
            steps_status="pending",
        )


class RecipeCardResponse(BaseModel):
    """The provider response requested by the recipe generation node."""

    model_config = ConfigDict(extra="forbid")

    recipes: list[RecipeCard] = Field(default_factory=list)


def recipe_card_batch_model(
    batch_ceiling: int,
    units_by_food: Mapping[str, Sequence[str]],
    *,
    extra_units: Sequence[str],
) -> type[RecipeCardResponse]:
    """Return a card response model whose JSON schema fits this kitchen.

    Gemini enforces the schema while it decodes. ``maxItems`` stops the batch
    at the ceiling instead of writing recipes the caller would discard, and
    an ingredient's unit must be one of the kitchen's units or
    ``extra_units``. Pydantic enforces
    neither rule, and the schema does not list the food ids, so
    ``generate_recipes`` trims an oversized batch and ``check_quality``
    rejects unknown foods. There is deliberately no minimum: an empty list is
    the honest answer for a kitchen that cannot make a meal.

    Args:
        batch_ceiling: The most recipes the model may return.
        units_by_food: Each usable food's id and the units it may be used in.
            Must not be empty, because an ingredient must name a food.
        extra_units: Units an ingredient may use beyond the foods' own,
            such as the spoon measures of ingredients that name no food.

    Raises:
        ValueError: When ``units_by_food`` is empty.
    """
    if not units_by_food:
        raise ValueError("A recipe batch schema needs at least one food")
    return create_model(
        f"RecipeCardBatchOf{batch_ceiling}",
        __base__=RecipeCardResponse,
        recipes=(
            list[RecipeCard],
            Field(
                default_factory=list,
                json_schema_extra={
                    "items": _card_schema(units_by_food, extra_units),
                    "maxItems": batch_ceiling,
                },
            ),
        ),
    )


# The largest unit enum a live Gemini call accepted next to the rest of the
# recipe schema. A longer list is sent as a plain string instead.
_MAX_UNIT_ENUM_VALUES = 30
_TEXT: dict[str, Any] = {"type": "string"}


def _object(properties: dict[str, Any], *optional: str) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": [name for name in properties if name not in optional],
    }


def _card_schema(
    units_by_food: Mapping[str, Sequence[str]], extra_units: Sequence[str]
) -> dict[str, Any]:
    """Return the JSON schema of one generated recipe card.

    Every field is required, because the model fills a required field more
    reliably than an optional one. ``main_component`` comes first, because
    structured output is written in key order. The schema
    holds one ingredient shape whatever the number of foods. Gemini answers
    ``400 INVALID_ARGUMENT`` when the schema lists the food ids, whether as
    one enum or as an ``anyOf`` with a variant for each food, so
    ``inventory_item_id`` is a plain string holding the food's prompt label
    from ``FoodLabels``, and ``check_quality`` rejects an ingredient whose
    label names no food. ``unit`` is limited to the units of all the foods
    together, plus ``extra_units``. A unit that belongs to a different food
    is left to the cook flow, which asks for the amount. Text that may be
    absent, such as ``prep``, is a plain string the model leaves empty, and
    validation reads it as None.
    """
    positive_whole = {"type": "integer", "minimum": 1}
    kitchen_units = list(
        dict.fromkeys(
            [
                *(unit for food_units in units_by_food.values() for unit in food_units),
                *extra_units,
            ]
        )
    )
    unit = (
        {**_TEXT, "enum": kitchen_units}
        if 0 < len(kitchen_units) <= _MAX_UNIT_ENUM_VALUES
        else _TEXT
    )
    ingredient = _object(
        {
            "name": _TEXT,
            "inventory_item_id": _TEXT,
            "use_amount": {"type": "number"},
            "unit": unit,
            "display_amount": _TEXT,
            "prep": _TEXT,
        }
    )
    return _object(
        {
            "main_component": _TEXT,
            "title": _TEXT,
            "headnote": _TEXT,
            "servings": positive_whole,
            "active_minutes": positive_whole,
            "total_minutes": positive_whole,
            "ingredients": {
                "type": "array",
                "minItems": 1,
                "items": ingredient,
            },
        }
    )


_STEP_SCHEMA = _object(
    {
        "phase": _TEXT,
        "instruction": _TEXT,
        "doneness_cue": _TEXT,
        "minutes": {"type": "integer"},
        "why": _TEXT,
        "uses": {"type": "array", "items": _TEXT},
    },
    "minutes",
)


class RecipeSteps(BaseModel):
    """What a recipe's second generation call writes for an approved card.

    Attributes:
        equipment: The pans, tools and appliances the method needs.
        steps: The method, one stage per step. A step's ``uses`` holds the
            prompt labels of the card's foods. The dish decides how many
            steps it needs, so the schema sets no maximum.
    """

    model_config = ConfigDict(extra="forbid")

    equipment: list[str]
    steps: list[RecipeStep] = Field(
        min_length=1, json_schema_extra={"items": _STEP_SCHEMA}
    )
