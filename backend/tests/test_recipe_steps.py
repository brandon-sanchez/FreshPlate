from __future__ import annotations

import asyncio
import json
from typing import Any

import pytest

from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.models import Recipe, RecipeSteps
from app.ai.agents.recipe_steps import BatchSteps, StepsCheck, write_recipe_steps
from app.ai.llm.errors import ProviderError
from app.ai.llm.providers import FakeProvider
from app.ai.llm.retry import PipelineDeadline
from tests.recipe_fakes import NO_BASICS, SOUND_STEPS

pytestmark = pytest.mark.asyncio

TOMATOES_ID = "00000000-0000-4000-8000-000000000001"
GARLIC_ID = "00000000-0000-4000-8000-000000000002"


def _card(title: str = "Garlic Tomatoes", **overrides: Any) -> Recipe:
    return Recipe.model_validate(
        {
            "title": title,
            "headnote": "Blistered tomatoes with a little garlic.",
            "servings": 2,
            "active_minutes": 10,
            "total_minutes": 25,
            "ingredients": [
                {
                    "name": "Garlic",
                    "inventory_item_id": GARLIC_ID,
                    "use_amount": 3,
                    "unit": "clove",
                    "display_amount": "3 cloves",
                    "prep": "minced",
                },
                {
                    "name": "Tomatoes",
                    "inventory_item_id": TOMATOES_ID,
                    "use_amount": 2,
                    "unit": "each",
                },
                {"name": "Olive oil", "use_amount": 1, "unit": "tbsp"},
            ],
            "steps_status": "pending",
            **overrides,
        }
    )


def _method(*steps: Any, equipment: tuple[str, ...] = ("large skillet",)) -> dict:
    return {"equipment": list(equipment), "steps": list(steps)}


METHOD = _method(
    {"instruction": "Blister the tomatoes\nCook them on high.", "uses": ["f2"]},
    {"instruction": "Add the garlic\nStir it in.", "uses": ["f1"]},
)


class StepsProvider:
    """Answers steps calls and steps judge calls from their own queues."""

    def __init__(self, methods: list[Any], checks: list[Any] | None = None) -> None:
        self._methods = FakeProvider(methods)
        self._checks = FakeProvider(checks or [])
        self.calls: list[dict[str, Any]] = []

    async def generate(self, prompt: str, **kwargs: Any) -> Any:
        self.calls.append({"prompt": prompt, **kwargs})
        if kwargs["response_model"] is RecipeSteps:
            return await self._methods.generate(prompt, **kwargs)
        assert kwargs["response_model"] is StepsCheck
        if not self._checks.pending:
            return StepsCheck.model_validate(SOUND_STEPS)
        return await self._checks.generate(prompt, **kwargs)

    def requests(self, model: type) -> list[dict[str, Any]]:
        return [
            json.loads(call["prompt"])
            for call in self.calls
            if call["response_model"] is model
        ]


async def _write(
    card: Recipe,
    provider: Any,
    *,
    basics: KitchenBasics = NO_BASICS,
    seconds: float = 40,
) -> Recipe:
    return await write_recipe_steps(
        card,
        provider,
        basics=basics,
        preferences={"meal": "dinner"},
        deadline=PipelineDeadline(seconds),
    )


async def test_a_kept_card_gets_its_steps_and_keeps_its_card() -> None:
    card = _card()
    provider = StepsProvider([METHOD])

    recipe = await _write(card, provider, basics=KitchenBasics(["Olive oil"]))

    assert recipe.steps_status == "ready"
    assert [step.uses for step in recipe.steps] == [[TOMATOES_ID], [GARLIC_ID]]
    assert recipe.equipment == ["large skillet"]
    assert [item.name for item in recipe.ingredients] == [
        "Tomatoes",
        "Garlic",
        "Olive oil",
    ]
    unchanged = {"steps", "equipment", "steps_status", "ingredients"}
    assert recipe.model_dump(exclude=unchanged) == card.model_dump(exclude=unchanged)
    assert sorted(recipe.ingredients, key=lambda item: item.name) == sorted(
        card.ingredients, key=lambda item: item.name
    )


async def test_the_writer_reads_the_card_with_labels_instead_of_food_ids() -> None:
    provider = StepsProvider([METHOD])

    await _write(_card(), provider, basics=KitchenBasics(["Olive oil"]))

    [request] = provider.requests(RecipeSteps)
    assert request["recipe"]["title"] == "Garlic Tomatoes"
    assert request["recipe"]["ingredients"] == [
        {
            "id": "f1",
            "name": "Garlic",
            "use_amount": 3.0,
            "unit": "clove",
            "display_amount": "3 cloves",
            "prep": "minced",
        },
        {"id": "f2", "name": "Tomatoes", "use_amount": 2.0, "unit": "each"},
        {"name": "Olive oil", "use_amount": 1.0, "unit": "tbsp"},
    ]
    assert request["kitchen_basics"] == ["Olive oil"]
    assert request["preferences"] == {"meal": "dinner"}
    assert "feedback" not in request
    assert not any(TOMATOES_ID in call["prompt"] for call in provider.calls)


async def test_writing_the_steps_of_a_ready_recipe_makes_no_call() -> None:
    provider = StepsProvider([METHOD])
    ready = await _write(_card(), provider)
    calls = len(provider.calls)

    again = await _write(ready, provider)

    assert again is ready
    assert len(provider.calls) == calls


async def test_a_failed_recipe_is_written_afresh() -> None:
    failed = _card(steps_status="failed")

    recipe = await _write(failed, StepsProvider([METHOD]))

    assert recipe.steps_status == "ready"


async def test_copied_step_numbers_and_unlisted_uses_are_tidied() -> None:
    method = _method(
        {
            "instruction": "Step 1: Blister the tomatoes\nCook them.",
            "uses": ["f2", "f9"],
        },
        {"instruction": "2. Add the garlic\nStir it in.", "uses": ["f1"]},
        "2-inch pieces\nCut the tomatoes.",
        "Step 4 - Serve",
    )

    recipe = await _write(_card(), StepsProvider([method]))

    assert [step.instruction for step in recipe.steps] == [
        "Blister the tomatoes\nCook them.",
        "Add the garlic\nStir it in.",
        "2-inch pieces\nCut the tomatoes.",
        "Serve",
    ]
    assert recipe.steps[0].uses == [TOMATOES_ID]


async def test_a_rejected_method_is_rewritten_once_with_the_reason() -> None:
    provider = StepsProvider(
        [METHOD, METHOD],
        [{"unlisted_foods": ["butter"], "coherent_method": True}, SOUND_STEPS],
    )

    recipe = await _write(_card(), provider)

    assert recipe.steps_status == "ready"
    first, second = provider.requests(RecipeSteps)
    assert "feedback" not in first
    assert second["feedback"] == (
        "the steps use foods the recipe does not list: ['butter']"
    )
    assert {**second, "feedback": None} == {**first, "feedback": None}


@pytest.mark.parametrize(
    "check",
    [
        {"unlisted_foods": ["butter"], "coherent_method": True},
        {"unlisted_foods": [], "coherent_method": False},
    ],
)
async def test_a_method_rejected_twice_marks_the_recipe_failed(check: dict) -> None:
    card = _card()
    provider = StepsProvider([METHOD, METHOD], [check, check])

    recipe = await _write(card, provider)

    assert recipe == card.model_copy(update={"steps_status": "failed"})
    assert len(provider.requests(RecipeSteps)) == 2


async def test_a_step_that_seasons_with_an_unlisted_flavor_is_rejected_in_code() -> (
    None
):
    seasoned = _method(
        {"instruction": "Season\nAdd the cumin and the tomatoes.", "uses": ["f2"]}
    )
    provider = StepsProvider([seasoned, METHOD])

    recipe = await _write(_card(), provider)

    assert recipe.steps_status == "ready"
    assert "cumin" in provider.requests(RecipeSteps)[1]["feedback"]
    assert len(provider.requests(StepsCheck)) == 1


async def test_the_steps_judge_never_counts_a_kitchen_basic_as_unlisted() -> None:
    provider = StepsProvider(
        [METHOD], [{"unlisted_foods": ["Salt"], "coherent_method": True}]
    )

    recipe = await _write(_card(), provider, basics=KitchenBasics(["salt"]))

    assert recipe.steps_status == "ready"
    [request] = provider.requests(StepsCheck)
    assert request["kitchen_basics"] == ["salt"]
    assert request["recipe"]["ingredients"] == ["Tomatoes", "Garlic", "Olive oil"]


@pytest.mark.parametrize("failing", ["writer", "judge"])
async def test_a_failed_call_marks_the_recipe_failed_without_a_second_try(
    failing: str,
) -> None:
    error = ProviderError("Gemini unavailable")
    provider = (
        StepsProvider([error, METHOD])
        if failing == "writer"
        else StepsProvider([METHOD, METHOD], [error])
    )

    recipe = await _write(_card(), provider)

    assert recipe.steps_status == "failed"
    assert len(provider.requests(RecipeSteps)) == 1


async def test_too_little_time_to_start_leaves_the_recipe_pending() -> None:
    card = _card()
    provider = StepsProvider([METHOD])

    recipe = await _write(card, provider, seconds=20)

    assert recipe is card
    assert provider.calls == []


async def test_a_rejection_with_too_little_time_to_rewrite_fails_the_recipe() -> None:
    now = [0.0]

    class SlowWriter(StepsProvider):
        async def generate(self, prompt: str, **kwargs: Any) -> Any:
            now[0] += 3
            return await super().generate(prompt, **kwargs)

    provider = SlowWriter(
        [METHOD, METHOD], [{"unlisted_foods": [], "coherent_method": False}]
    )

    recipe = await write_recipe_steps(
        _card(),
        provider,
        basics=NO_BASICS,
        preferences={},
        deadline=PipelineDeadline(25, clock=lambda: now[0]),
    )

    assert recipe.steps_status == "failed"
    assert len(provider.requests(RecipeSteps)) == 1


class _Writer:
    """Marks a recipe ready after ``delays[title]`` seconds."""

    def __init__(self, delays: dict[str, float] | None = None) -> None:
        self._delays = delays or {}
        self.titles: list[str] = []

    async def __call__(self, recipe: Recipe) -> Recipe:
        self.titles.append(recipe.title)
        await asyncio.sleep(self._delays.get(recipe.title, 0))
        return recipe.model_copy(
            update={"steps": ["Cook."], "steps_status": "ready"}
        ).model_copy()


def _status(recipes: list[Recipe]) -> dict[str, str]:
    return {recipe.title: recipe.steps_status for recipe in recipes}


async def test_a_batch_writes_steps_for_each_kept_dish_the_feed_will_show() -> None:
    writer = _Writer()
    batch = BatchSteps(writer, exclude_titles=["Shown before"])
    cards = [
        _card("Roast tomatoes"),
        _card("The roast tomatoes"),
        _card("Shown Before"),
        _card("Tomato soup"),
    ]

    for card in cards:
        batch.add(card)
    results = await batch.results(cards)

    assert writer.titles == ["Roast tomatoes", "Tomato soup"]
    assert _status(results) == {
        "Roast tomatoes": "ready",
        "The roast tomatoes": "pending",
        "Shown Before": "pending",
        "Tomato soup": "ready",
    }


async def test_a_batch_leaves_slow_steps_it_was_not_asked_to_wait_for_pending() -> None:
    writer = _Writer({"Tomato soup": 5, "Tomato salad": 0})
    batch = BatchSteps(writer, exclude_titles=[])
    cards = [_card("Roast tomatoes"), _card("Tomato soup"), _card("Tomato salad")]
    for card in cards:
        batch.add(card)
    await asyncio.sleep(0.01)

    results = await asyncio.wait_for(
        batch.results(cards, wait_for=lambda recipe: recipe.title == "Roast tomatoes"),
        timeout=1,
    )

    assert _status(results) == {
        "Roast tomatoes": "ready",
        "Tomato soup": "pending",
        "Tomato salad": "ready",
    }
