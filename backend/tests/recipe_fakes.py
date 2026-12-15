"""Fake provider responses for the recipe pipeline's per-recipe calls."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from pydantic import Field, create_model

from app.ai.agents.food_labels import FoodLabels
from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.limits import DEFAULT_BATCH_CEILING
from app.ai.agents.meal_quality import MealCheck
from app.ai.agents.models import RecipeCardResponse, RecipeSteps
from app.ai.agents.nodes import analyze_inventory
from app.ai.agents.recipe_steps import StepsCheck
from app.ai.llm.providers import FakeProvider, FakeResponse


def batch_responses(
    *recipes: dict[str, Any], calls: int = DEFAULT_BATCH_CEILING
) -> list[dict[str, Any]]:
    """Return the queued FakeProvider answers for one generation batch.

    A batch makes one call per recipe up to its ceiling, so each recipe
    answers one call and each remaining call answers with no recipe.
    """
    if len(recipes) > calls:
        raise ValueError("A batch can't answer with more recipes than calls")
    return [{"recipes": [recipe]} for recipe in recipes] + [{"recipes": []}] * (
        calls - len(recipes)
    )


def model_answer(
    recipe: Mapping[str, Any],
    inventory: Sequence[Mapping[str, Any]],
    basics: KitchenBasics,
) -> dict[str, Any]:
    """Return ``recipe`` as the model writes it, naming foods by prompt label.

    ``recipe`` names foods by their real ids, and ``inventory`` and
    ``basics`` are the kitchen the generation prompt lists. An ingredient
    with no id is a kitchen basic, as ``KitchenBasics.supplies`` reads it,
    and gets the label of the listed basic it names. String steps pass
    through.
    """
    analysis = analyze_inventory({"inventory": inventory, "kitchen_basics": basics})
    labels = FoodLabels(
        (item["id"] for item in analysis["usable_items"]), analysis["kitchen_basics"]
    )

    def ingredient_label(item: Mapping[str, Any]) -> str:
        food_id = item.get("inventory_item_id")
        if food_id is None:
            return labels.basic_label(item["name"])
        return labels.label(food_id)

    return {
        **recipe,
        "ingredients": [
            {**item, "inventory_item_id": ingredient_label(item)}
            for item in recipe["ingredients"]
        ],
        "steps": [
            step
            if isinstance(step, str)
            else {
                **step,
                "uses": [labels.label(food_id) for food_id in step.get("uses", [])],
            }
            for step in recipe["steps"]
        ],
    }


NO_BASICS = KitchenBasics(())


ELIGIBLE: dict[str, Any] = {
    "main_component": "Fixture main component",
    "dish_reasoning": "A meal on its own",
    "named_dish_reasoning": "No dish named",
    "portion_reasoning": "A full plate per serving",
    "unlisted_foods": [],
    "names_a_dish": False,
    "is_named_dish": True,
    "is_requested_dish": True,
    "realistic_portions": True,
}
"""The judge's checklist for a recipe it keeps."""

WRONG_DISH = {**ELIGIBLE, "is_requested_dish": False}
"""The judge's checklist for a recipe that isn't the requested dish."""


SOUND_STEPS: dict[str, Any] = {"unlisted_foods": [], "coherent_method": True}
"""The steps judge's checklist for a method it keeps."""

FALLBACK_STEPS: dict[str, Any] = {
    "equipment": ["skillet"],
    "steps": [{"instruction": "Cook everything."}],
}
"""The method a fake writes for a recipe whose answer held no steps."""


class CardFirstProvider:
    """Splits a scripted provider's whole-recipe answers into the two calls.

    Test scripts answer a generation call with a whole recipe. A card call
    goes to ``inner``, and its answer comes back without each recipe's
    ``steps`` and ``equipment``, which are remembered by title. A steps
    call for that title answers with them, or with ``FALLBACK_STEPS`` when
    the recipe held none, after turning each step's ``uses`` into the
    labels its prompt gives. Every other call goes to ``inner`` unchanged,
    except a steps judge call, which is answered here.

    Attributes:
        steps_calls: Every steps call and steps judge call, in call order.
    """

    def __init__(
        self,
        inner: Any,
        *,
        steps: Mapping[str, FakeResponse | list[FakeResponse]] | None = None,
        steps_judge: Mapping[str, FakeResponse | list[FakeResponse]] | None = None,
    ) -> None:
        """Wrap ``inner``.

        Args:
            inner: A provider that answers card calls with whole recipes.
            steps: Answers for steps calls by recipe title, which win over
                the steps a card answer held. A list is used up in order,
                one answer per call.
            steps_judge: Answers for steps judge calls by recipe title. A
                title with no entry is kept with ``SOUND_STEPS``.
        """
        self._inner = inner
        self._written: dict[str, dict[str, Any]] = {}
        self._steps = _queues(steps)
        self._steps_judge = _queues(steps_judge)
        self.steps_calls: list[dict[str, Any]] = []

    @property
    def steps_titles(self) -> list[str]:
        """Return the title of each recipe a steps call wrote, in call order."""
        return [
            json.loads(call["prompt"])["recipe"]["title"]
            for call in self.steps_calls
            if call["response_model"] is RecipeSteps
        ]

    async def generate(self, prompt: str, **kwargs: Any) -> Any:
        model = kwargs["response_model"]
        if issubclass(model, RecipeCardResponse):
            answer = await self._inner.generate(
                prompt, **{**kwargs, "response_model": _whole_recipes(model)}
            )
            return model.model_validate(
                {"recipes": [self._card(recipe) for recipe in answer.recipes]}
            )
        if model is not RecipeSteps and model is not StepsCheck:
            return await self._inner.generate(prompt, **kwargs)
        self.steps_calls.append({"prompt": prompt, **kwargs})
        request = json.loads(prompt)
        title = request["recipe"]["title"]
        if model is StepsCheck:
            queued = self._steps_judge.get(title)
            answer = queued.pop(0) if queued else SOUND_STEPS
        else:
            queued = self._steps.get(title)
            answer = queued.pop(0) if queued else self._method(request)
        return await FakeProvider([answer]).generate(prompt, **kwargs)

    def _card(self, recipe: dict[str, Any]) -> dict[str, Any]:
        card = dict(recipe)
        self._written[card["title"].strip()] = {
            "equipment": card.pop("equipment", []),
            "steps": card.pop("steps", []),
            "foods": [item.get("inventory_item_id") for item in card["ingredients"]],
        }
        cook_time = card.pop("cook_time_minutes", None)
        card.setdefault("total_minutes", cook_time)
        return card

    def _method(self, request: Mapping[str, Any]) -> dict[str, Any]:
        written = self._written.get(request["recipe"]["title"], {})
        if not written.get("steps"):
            return FALLBACK_STEPS
        return {
            "equipment": written["equipment"],
            "steps": [
                step
                if isinstance(step, str)
                else {**step, "uses": _step_labels(step, written["foods"], request)}
                for step in written["steps"]
            ],
        }


def _whole_recipes(model: type[RecipeCardResponse]) -> type[RecipeCardResponse]:
    """Return ``model`` with its recipes left as the script wrote them.

    The schema stays the card call's, so a test can still read it from the
    recorded call.
    """
    return create_model(
        model.__name__,
        __base__=model,
        recipes=(
            list[dict[str, Any]],
            Field(
                default_factory=list,
                json_schema_extra=model.model_fields["recipes"].json_schema_extra,
            ),
        ),
    )


def _queues(
    answers: Mapping[str, FakeResponse | list[FakeResponse]] | None,
) -> dict[str, list[FakeResponse]]:
    return {
        title: list(queued) if isinstance(queued, list) else [queued]
        for title, queued in (answers or {}).items()
    }


def _step_labels(
    step: Mapping[str, Any], foods: Sequence[str | None], request: Mapping[str, Any]
) -> list[str]:
    """Return a scripted step's ``uses`` as the steps prompt labels them.

    ``foods`` holds each ingredient's id as the card answer wrote it, in the
    order the steps prompt lists the ingredients. A use that names no food
    ingredient passes through.
    """
    labels = {
        food: item["id"]
        for food, item in zip(foods, request["recipe"]["ingredients"], strict=True)
        if "id" in item
    }
    return [labels.get(use, use) for use in step.get("uses", [])]


class MealFakeProvider(CardFirstProvider):
    """A fake provider that answers generation and judge calls separately.

    Card calls take whole-recipe answers from ``generations`` in order, and
    steps calls answer as ``CardFirstProvider`` describes. A meal judge
    call answers from ``judge`` by the judged recipe's title: a list is
    used up in order, one answer per call, and a title with no entry is
    kept with ``ELIGIBLE``. Every card and meal judge call is recorded in
    ``calls``.
    """

    def __init__(
        self,
        generations: Iterable[FakeResponse] = (),
        judge: Mapping[str, FakeResponse | list[FakeResponse]] | None = None,
        *,
        steps: Mapping[str, FakeResponse | list[FakeResponse]] | None = None,
        steps_judge: Mapping[str, FakeResponse | list[FakeResponse]] | None = None,
    ) -> None:
        self._script = _MealScript(generations, judge)
        super().__init__(self._script, steps=steps, steps_judge=steps_judge)
        self.calls = self._script.calls

    @property
    def unused_generations(self) -> int:
        """Return how many queued generation answers no call has used."""
        return self._script.generations.pending

    @property
    def judged_titles(self) -> list[str]:
        """Return the title of each recipe a judge call saw, in call order."""
        return [
            json.loads(call["prompt"])["recipe"]["title"]
            for call in self.calls
            if call["response_model"] is MealCheck
        ]


class _MealScript:
    def __init__(
        self,
        generations: Iterable[FakeResponse],
        judge: Mapping[str, FakeResponse | list[FakeResponse]] | None,
    ) -> None:
        self.generations = FakeProvider(generations)
        self._judge = _queues(judge)
        self.calls: list[dict[str, Any]] = []

    async def generate(self, prompt: str, **kwargs: Any) -> Any:
        self.calls.append({"prompt": prompt, **kwargs})
        if kwargs["response_model"] is not MealCheck:
            return await self.generations.generate(prompt, **kwargs)
        title = json.loads(prompt)["recipe"]["title"]
        answers = self._judge.get(title)
        answer = answers.pop(0) if answers else ELIGIBLE
        return await FakeProvider([answer]).generate(prompt, **kwargs)
