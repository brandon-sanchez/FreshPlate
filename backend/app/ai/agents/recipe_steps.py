"""Write and check the steps of a recipe whose card the meal review kept."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import Awaitable, Callable, Iterable, Mapping, Sequence
from typing import Any, TypeVar

from pydantic import BaseModel, ConfigDict, Field

from app.ai.agents.diversity import drop_near_duplicate_titles, title_key
from app.ai.agents.flavor_claims import unlisted_flavors
from app.ai.agents.food_labels import FoodLabels
from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.models import Recipe, RecipeSteps
from app.ai.agents.nodes import (
    QUALITY_RETRY_MIN_BUDGET_SECONDS,
    deadline_before_review,
)
from app.ai.llm.errors import ProviderError
from app.ai.llm.protocol import LLMProvider
from app.ai.llm.retry import PipelineDeadline
from app.ai.prompts.loader import PromptTemplate, load_prompt

logger = logging.getLogger("freshplate.ai.recipes")

_R = TypeVar("_R", bound=Recipe)

MAX_STEPS_REWRITES = 1
# Mirrors COPIED_STEP_PREFIX in mobile/lib/recipe-format.ts.
_COPIED_STEP_PREFIX = re.compile(
    r"^\s*(?:step\s*\d+\s*[:.)\-–—]?|\d+\s*[:.)])\s*", flags=re.IGNORECASE
)

StepsWriter = Callable[[Recipe], Awaitable[Recipe]]
"""Return a kept card with its steps written, or marked failed."""


class StepsCheck(BaseModel):
    """The steps judge's checklist answers for one recipe's method."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    unlisted_foods: list[str] = Field(
        description="Foods, seasonings, fats or condiments the steps tell the "
        "cook to use that are not among the recipe's ingredients. Kitchen "
        "basics never count."
    )
    coherent_method: bool = Field(
        description="True if the steps form a sensible way to cook this dish."
    )


async def write_recipe_steps(
    recipe: _R,
    provider: LLMProvider,
    *,
    basics: KitchenBasics,
    preferences: Mapping[str, Any],
    deadline: PipelineDeadline,
    prompt: PromptTemplate | None = None,
    judge: PromptTemplate | None = None,
) -> _R:
    """Write the steps and equipment of a recipe whose card was kept.

    Makes one provider call that writes the method from the card, then
    checks it: in code for seasonings the ingredients don't supply (see
    ``unlisted_flavors``), then with one judge call for foods the card
    doesn't list and for a method that makes no sense. A rejected method is
    rewritten up to ``MAX_STEPS_REWRITES`` times with the rejection as
    feedback. Every attempt needs ``QUALITY_RETRY_MIN_BUDGET_SECONDS`` left
    to start, which covers the writer and its judge. The card's
    title, headnote, servings, times and amounts never change. Ingredients
    are put in order of first use.

    Asking again is safe: a ``ready`` recipe is returned as it is with no
    provider call, and a ``pending`` or ``failed`` one is written afresh.

    Args:
        recipe: A recipe the meal review kept.
        provider: The model client the writer and the judge run on.
        basics: The household's kitchen basics, which steps may use freely.
        preferences: The session's answers, passed to the writer.
        deadline: When the steps must be written and checked.
        prompt: The writer prompt, or None to load ``write_recipe_steps``.
        judge: The judge prompt, or None to load ``assess_recipe_steps``.

    Returns:
        The recipe with ``steps_status`` ``ready`` and its steps, or
        ``failed`` when a call failed, the method stayed rejected or time
        ran out mid-attempt. When too little time is left to start, the
        same ``recipe`` object comes back.
    """
    if (
        recipe.steps_status == "ready"
        or deadline.remaining_seconds < QUALITY_RETRY_MIN_BUDGET_SECONDS
    ):
        return recipe
    writer = prompt or load_prompt("write_recipe_steps")
    reviewer = judge or load_prompt("assess_recipe_steps")
    labels = FoodLabels(
        dict.fromkeys(
            item.inventory_item_id
            for item in recipe.ingredients
            if item.inventory_item_id is not None
        ),
        KitchenBasics(()),
    )
    feedback: str | None = None
    for rewrite in range(MAX_STEPS_REWRITES + 1):
        started = time.monotonic()
        written_at: float | None = None
        try:
            written = await provider.generate(
                _writer_prompt(recipe, labels, basics, preferences, feedback),
                response_model=RecipeSteps,
                system_instruction=writer.system,
                deadline=deadline_before_review(deadline),
                thinking=writer.thinking,
            )
            candidate = _with_steps(recipe, RecipeSteps.model_validate(written), labels)
            written_at = time.monotonic()
            feedback = _flavor_issue(candidate) or await _judge_issue(
                candidate, provider, basics, reviewer, deadline
            )
        except ProviderError as error:
            logger.warning("Recipe steps for %r failed: %r", recipe.title, error)
            _log_attempt(recipe, rewrite, started, written_at, "failed")
            break
        if feedback is None:
            _log_attempt(recipe, rewrite, started, written_at, "ready")
            return candidate
        _log_attempt(recipe, rewrite, started, written_at, "rejected")
        if deadline.remaining_seconds < QUALITY_RETRY_MIN_BUDGET_SECONDS:
            break
    return recipe.model_copy(update={"steps_status": "failed"})


class BatchSteps:
    """Writes the steps of a batch's kept cards while the batch goes on.

    The card writer hands each recipe to ``add`` as soon as the meal review
    keeps it, and its steps start at once, beside its photo. A recipe gets
    no steps when its title is in ``exclude_titles``, since the feed drops
    it, or when it repeats the dish of a recipe kept before it, since
    ``drop_near_duplicate_titles`` drops it.
    """

    def __init__(self, write: StepsWriter, *, exclude_titles: Iterable[str]) -> None:
        """Prepare the steps of one batch.

        Args:
            write: Writes one kept recipe's steps. It must return the recipe
                marked failed, not raise, when a provider call fails.
            exclude_titles: Titles the feed already showed.
        """
        self._write = write
        self._excluded = {title_key(title) for title in exclude_titles}
        self._kept: list[Recipe] = []
        self._tasks: dict[str, asyncio.Task[Recipe]] = {}

    def add(self, recipe: Recipe) -> None:
        """Start writing the steps of a kept recipe, if the feed shows it."""
        if drop_near_duplicate_titles([*self._kept, recipe])[-1] is not recipe:
            return
        self._kept.append(recipe)
        key = title_key(recipe.title)
        if key not in self._excluded:
            self._tasks[key] = asyncio.create_task(self._write(recipe))

    async def results(
        self,
        recipes: Sequence[Recipe],
        *,
        wait_for: Callable[[Recipe], bool] = lambda _: True,
    ) -> list[Recipe]:
        """Return ``recipes`` in order, each with the steps written for it.

        Args:
            recipes: The batch's kept recipes.
            wait_for: Whether to wait for a recipe's steps. Steps still being
                written for any other recipe are cancelled, and it comes
                back ``pending``.

        Returns:
            Each recipe as its writer returned it, or unchanged when its
            steps never started or were cancelled.
        """
        try:
            return [await self._result(recipe, wait_for) for recipe in recipes]
        finally:
            self.cancel()

    def cancel(self) -> None:
        """Cancel every unfinished steps call, as when the batch failed."""
        for task in self._tasks.values():
            task.cancel()

    async def _result(
        self, recipe: Recipe, wait_for: Callable[[Recipe], bool]
    ) -> Recipe:
        task = self._tasks.get(title_key(recipe.title))
        if task is None or not (task.done() or wait_for(recipe)):
            return recipe
        return await task


def _writer_prompt(
    recipe: Recipe,
    labels: FoodLabels,
    basics: KitchenBasics,
    preferences: Mapping[str, Any],
    feedback: str | None,
) -> str:
    """Return the request the steps writer reads, as JSON.

    Each food ingredient carries its ``FoodLabels`` label as ``id``, which
    is what a step's ``uses`` lists. A kitchen basic has no id.
    """
    payload = {
        "recipe": {
            **_card_fields(recipe),
            "ingredients": [
                {
                    **(
                        {}
                        if item.inventory_item_id is None
                        else {"id": labels.label(item.inventory_item_id)}
                    ),
                    **item.model_dump(
                        mode="json",
                        include={
                            "name",
                            "use_amount",
                            "unit",
                            "display_amount",
                            "prep",
                        },
                        exclude_none=True,
                    ),
                }
                for item in recipe.ingredients
            ],
        },
        "kitchen_basics": list(basics.names),
        "preferences": preferences,
        **({} if feedback is None else {"feedback": feedback}),
    }
    return json.dumps(payload, sort_keys=True, default=str)


def _card_fields(recipe: Recipe) -> dict[str, Any]:
    return recipe.model_dump(
        mode="json",
        include={"title", "headnote", "servings", "active_minutes", "total_minutes"},
    )


def _with_steps(recipe: _R, written: RecipeSteps, labels: FoodLabels) -> _R:
    """Return ``recipe`` made ready with ``written``, fixing harmless slips.

    The model sometimes numbers steps despite the prompt, and a step's
    ``uses`` may name a food the recipe does not list. Ingredients are put
    in order of first use, because the card listed them before the method
    existed.
    """
    ready = labels.resolve(
        recipe.model_copy(
            update={
                "steps": written.steps,
                "equipment": written.equipment,
                "steps_status": "ready",
            }
        )
    )
    listed = {item.inventory_item_id for item in ready.ingredients}
    steps = [
        step.model_copy(
            update={
                "instruction": _COPIED_STEP_PREFIX.sub("", step.instruction, count=1)
                or step.instruction,
                "uses": [food_id for food_id in step.uses if food_id in listed],
            }
        )
        for step in ready.steps
    ]
    first_use: dict[str, int] = {}
    for index, step in enumerate(steps):
        for food_id in step.uses:
            first_use.setdefault(food_id, index)
    ingredients = sorted(
        ready.ingredients,
        key=lambda item: first_use.get(item.inventory_item_id or "", len(steps)),
    )
    return ready.model_copy(update={"steps": steps, "ingredients": ingredients})


def _flavor_issue(recipe: Recipe) -> str | None:
    flavors = unlisted_flavors(recipe)
    if not flavors:
        return None
    return (
        f"the steps name {', '.join(flavors)}, which no ingredient supplies; "
        "use only the listed ingredients"
    )


async def _judge_issue(
    recipe: Recipe,
    provider: LLMProvider,
    basics: KitchenBasics,
    judge: PromptTemplate,
    deadline: PipelineDeadline,
) -> str | None:
    """Return why the steps judge rejects ``recipe``'s method, or None.

    Raises:
        ProviderError: When the call fails or the deadline runs out, so
            steps are never released unreviewed.
    """
    payload = {
        "recipe": {
            **_card_fields(recipe),
            "ingredients": [item.name for item in recipe.ingredients],
            "equipment": recipe.equipment,
            "steps": [
                step.model_dump(mode="json", exclude={"uses"}, exclude_none=True)
                for step in recipe.steps
            ],
        },
        "kitchen_basics": list(basics.names),
    }
    if deadline.expired:
        raise ProviderError("Recipe steps assessment deadline exhausted")
    try:
        response = await provider.generate(
            json.dumps(payload, sort_keys=True, default=str),
            response_model=StepsCheck,
            system_instruction=judge.system,
            deadline=deadline,
            thinking=judge.thinking,
        )
        if deadline.expired:
            raise ProviderError("Recipe steps assessment deadline exhausted")
        check = StepsCheck.model_validate(response)
    except ProviderError:
        raise
    except Exception as exc:
        raise ProviderError("Recipe steps assessment unavailable", cause=exc) from exc
    unlisted = [food for food in check.unlisted_foods if not basics.has_name(food)]
    if unlisted:
        return f"the steps use foods the recipe does not list: {unlisted}"
    if not check.coherent_method:
        return "the steps do not form a sensible method"
    return None


def _log_attempt(
    recipe: Recipe,
    rewrite: int,
    started: float,
    written_at: float | None,
    outcome: str,
) -> None:
    """Log one steps attempt's writing and checking seconds.

    ``written_at`` is None when the attempt failed before its steps were written.
    """
    finished = time.monotonic()
    attempt = {
        "outcome": outcome,
        "rewrite": rewrite,
        "writing_seconds": round((written_at or finished) - started, 2),
        "check_seconds": None
        if written_at is None
        else round(finished - written_at, 2),
        "title": recipe.title,
    }
    logger.info(
        "Recipe steps %s",
        " ".join(f"{key}={value}" for key, value in attempt.items()),
        extra={"recipe_steps": attempt},
    )
