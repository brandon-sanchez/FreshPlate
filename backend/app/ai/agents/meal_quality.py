"""Review one generated recipe: inventory checks, portion checks, then the judge."""

from __future__ import annotations

import json
import logging
import time
from collections.abc import Mapping
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.ai.agents.dish import DishRequest, dish_request
from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.models import Recipe
from app.ai.agents.nodes import check_quality
from app.ai.agents.portions import PortionVerdict, meal_portion_issue
from app.ai.agents.state import RecipeReview
from app.ai.llm.errors import ProviderError
from app.ai.llm.protocol import LLMProvider
from app.ai.llm.retry import PipelineDeadline
from app.ai.prompts.loader import PromptTemplate, load_prompt

logger = logging.getLogger("freshplate.ai.recipes")

MealVerdict = Literal[
    "eligible", "wrong_dish", "insufficient", "incoherent", "unsupported_ingredient"
]


class MealCheck(BaseModel):
    """The judge's checklist answers for one recipe.

    Structured output is written in key order, so the reasoning fields come
    before the yes/no answers they justify. Code, not the model, turns the
    answers into a verdict.
    """

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    main_component: str = Field(
        description="The food that makes this dish the requested dish, with its "
        "amount per serving."
    )
    dish_reasoning: str = Field(
        description="What kind of dish is this: a meal, a snack, a dessert, a "
        "side dish, a garnish plate or something else? Would most people eat it "
        "on its own as the requested_dish?"
    )
    named_dish_reasoning: str = Field(
        description="Does named_dish name a particular dish, such as lemon rice, "
        "rather than an occasion, a mood, a craving or who is eating? If it "
        "does, is this recipe that dish or a close version of it?"
    )
    portion_reasoning: str = Field(
        description="Is the amount of food per serving what a person would eat as "
        "this dish: the named dish when named_dish names one, otherwise the "
        "requested_dish? Compare the main component and total food to the "
        "stated servings."
    )
    unlisted_foods: list[str] = Field(
        description="Foods named in the title, steps or ingredients that are not in "
        "the kitchen items. An ingredient is listed only when it is the same food "
        "as the kitchen item whose recipe_names include it. Kitchen basics never "
        "count."
    )
    names_a_dish: bool = Field(
        description="True if named_dish names a particular dish. False when it "
        "is null or names an occasion, a mood, a craving or who is eating."
    )
    is_named_dish: bool = Field(
        description="True if this recipe is the dish named_dish names or a "
        "close version of it, or if named_dish names no dish. False for a "
        "different kind of dish, such as a salad when the cook named a curry."
    )
    is_requested_dish: bool = Field(
        description="True if most people would eat this on its own as the "
        "requested_dish. False for a side dish, a garnish plate, vegetables that "
        "are not built into a full dish, a plain or lightly flavored grain or "
        "starch with a few vegetables, or one ingredient plus seasoning. When the "
        "requested_dish is a meal, also False for a snack, a snack plate or a "
        "dessert."
    )
    realistic_portions: bool
    coherent_method: bool = Field(
        description="True if the steps form a sensible way to cook this dish."
    )


def meal_verdict(
    check: MealCheck,
    request: DishRequest,
    basics: KitchenBasics,
    portion: tuple[PortionVerdict, str] | None = None,
) -> tuple[MealVerdict, str]:
    """Return the first failed check as a verdict and reason.

    The reason goes back to the generator as retry feedback, so a
    ``wrong_dish`` reason names the dish the cook asked for. A food the
    judge calls unlisted is ignored when it is one of ``basics``, the
    household's kitchen basics. A recipe that isn't the dish the cook
    named is the wrong dish. When the judge says the cook named a dish and
    ``request.named_dish_wins``, the meal rule doesn't apply: ``portion``
    and the answer to ``is_requested_dish`` are ignored, so a named side
    dish or salad is kept. Otherwise ``portion``, the code portion check's
    failure, rejects the recipe before the judge's own dish answer.
    """
    unlisted = [food for food in check.unlisted_foods if not basics.has_name(food)]
    if unlisted:
        return "unsupported_ingredient", f"names foods not in the kitchen: {unlisted}"
    names_a_dish = request.named is not None and check.names_a_dish
    if names_a_dish and not check.is_named_dish:
        return (
            "wrong_dish",
            f'not the "{request.named}" the cook asked for: '
            f"{check.named_dish_reasoning}",
        )
    named_dish_wins = names_a_dish and request.named_dish_wins
    if portion is not None and not named_dish_wins:
        return portion
    if not check.is_requested_dish and not named_dish_wins:
        return (
            "wrong_dish",
            f"not a {request.kind} on its own: {check.dish_reasoning}",
        )
    if not check.realistic_portions:
        return "insufficient", check.portion_reasoning
    if not check.coherent_method:
        return "incoherent", "steps do not form a sensible method"
    return "eligible", check.main_component


async def assess_meal(
    recipe: Recipe,
    state: Mapping[str, Any],
    provider: LLMProvider,
    *,
    prompt: PromptTemplate | None = None,
    deadline: PipelineDeadline,
    portion: tuple[PortionVerdict, str] | None = None,
) -> tuple[MealVerdict, str]:
    """Ask the Gemini judge whether ``recipe`` is the dish the cook asked for.

    Makes one provider call for this recipe alone. The judge is told which
    kind of dish the session asks for, the cook's free text and the dish
    rule, from ``dish_request``, and sees only the kitchen items the recipe
    uses, plus the kitchen basics.

    Args:
        recipe: A recipe that already passed the inventory checks.
        state: The recipe state; ``usable_items``, ``kitchen_basics`` and
            ``preferences`` are read.
        provider: The model client the judge runs on.
        prompt: The judge prompt, or None to load ``assess_meals``.
        deadline: The pipeline deadline the call must finish inside.
        portion: The code portion check's failure, which ``meal_verdict``
            applies unless the judge confirms a named dish that wins.

    Returns:
        The verdict and its reason: the main component when eligible, or
        retry feedback when not.

    Raises:
        ProviderError: When the call fails, the deadline runs out, or the
            answer doesn't fit the checklist.
    """
    template = prompt or load_prompt("assess_meals")
    inventory_by_id = {item["id"]: item for item in state.get("usable_items", [])}
    preferences = state.get("preferences", {})
    request = dish_request(preferences)
    basics: KitchenBasics = state["kitchen_basics"]
    payload = {
        "recipe": recipe.model_dump(mode="json"),
        "kitchen_items": _kitchen_items(recipe, inventory_by_id),
        "kitchen_basics": list(basics.names),
        "preferences": preferences,
        "requested_dish": request.kind,
        "named_dish": request.named,
        "dish_rule": request.rule(),
    }
    if deadline.expired:
        raise ProviderError("Meal assessment deadline exhausted")
    try:
        response = await provider.generate(
            json.dumps(payload, sort_keys=True, default=str),
            response_model=MealCheck,
            system_instruction=template.system,
            deadline=deadline,
            thinking=template.thinking,
        )
        if deadline.expired:
            raise ProviderError("Meal assessment deadline exhausted")
        check = MealCheck.model_validate(response)
    except ProviderError:
        raise
    except Exception as exc:
        raise ProviderError("Meal assessment unavailable", cause=exc) from exc
    return meal_verdict(check, request, basics, portion)


async def review_recipe(
    recipe: Recipe,
    state: Mapping[str, Any],
    provider: LLMProvider,
    *,
    prompt: PromptTemplate | None = None,
    deadline: PipelineDeadline,
) -> RecipeReview:
    """Check one generated recipe in code, then ask the judge only if it passes.

    The inventory checks of ``check_quality`` run first, then
    ``meal_portion_issue``. A recipe either check rejects gets its feedback
    with no model call, except that a portion failure goes on to the judge
    when the cook wrote words that may name a winning dish
    (``DishRequest.named_dish_wins``): only the judge can tell a named side
    dish from an occasion such as "date night", and the failure stands
    unless it confirms a named dish. Logs the verdict and the judge's time
    for each recipe that passes the inventory checks.

    Args:
        recipe: One recipe as a generation call returned it.
        state: The recipe state ``check_quality`` and ``assess_meal`` read.
        provider: The model client the judge runs on.
        prompt: The judge prompt, or None to load ``assess_meals``.
        deadline: The pipeline deadline the judge call must finish inside.

    Returns:
        The tidied recipe when it passes, or why it was rejected, as
        ``Recipe '<title>': <reason>``.

    Raises:
        ProviderError: When the judge call fails, so the recipe is never
            released unreviewed.
    """
    grounded = check_quality({**state, "generated_recipes": [recipe]})
    if not grounded["valid_recipes"]:
        return RecipeReview(None, grounded["quality_feedback"])
    tidy = grounded["valid_recipes"][0]
    request = dish_request(state.get("preferences", {}))
    portion = meal_portion_issue(tidy, state.get("usable_items", []), request.kind)
    if portion is not None and not request.named_dish_wins:
        verdict, reason = portion
        _log_review(tidy, verdict, judge_seconds=None)
        return RecipeReview(None, f"Recipe '{tidy.title}': {verdict}: {reason}")

    started = time.monotonic()
    verdict, reason = await assess_meal(
        tidy, state, provider, prompt=prompt, deadline=deadline, portion=portion
    )
    _log_review(tidy, verdict, judge_seconds=time.monotonic() - started)
    if verdict == "eligible":
        return RecipeReview(tidy, None)
    return RecipeReview(None, f"Recipe '{tidy.title}': {verdict}: {reason}")


def _log_review(
    recipe: Recipe, verdict: MealVerdict, *, judge_seconds: float | None
) -> None:
    """Log one review, so judge time and rejections by check can be tuned.

    ``judge_seconds`` is None when code rejected the recipe without a judge
    call. The judge call's tokens are in the provider's own call record.
    """
    review = {
        "verdict": verdict,
        "checked_by": "code" if judge_seconds is None else "judge",
        "judge_seconds": None if judge_seconds is None else round(judge_seconds, 2),
        "title": recipe.title,
    }
    logger.info(
        "Recipe review %s",
        " ".join(f"{key}={value}" for key, value in review.items()),
        extra={"recipe_review": review},
    )


def _kitchen_items(
    recipe: Recipe, inventory_by_id: Mapping[str, Mapping[str, Any]]
) -> list[dict[str, Any]]:
    """Return the inventory items this recipe uses, in their stock units.

    The judge only needs the items a recipe draws on, so its prompt stays the
    same size whether the kitchen holds ten items or five hundred. Each item
    lists the recipe's names for the ingredients mapped to it, because the
    generation schema makes every ingredient pick a food, and the judge is
    what catches "chicken thighs" mapped to the olive oil.
    """
    items: dict[str, dict[str, Any]] = {}
    for ingredient in recipe.ingredients:
        if ingredient.inventory_item_id in inventory_by_id:
            item = inventory_by_id[ingredient.inventory_item_id]
            entry = items.setdefault(
                item["id"],
                {
                    "name": item["name"],
                    "quantity": item["quantity"],
                    "unit": item["unit"],
                    "recipe_names": [],
                },
            )
            entry["recipe_names"].append(ingredient.name)
    return list(items.values())
