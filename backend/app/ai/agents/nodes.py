"""Recipe graph nodes and their deterministic seams."""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import date
from decimal import Decimal
from typing import Any, Protocol

from pydantic import TypeAdapter, ValidationError

from app.ai.agents.diet import Diet, requested_diet
from app.ai.agents.dish import DishRequest, dish_request
from app.ai.agents.diversity import (
    MAIN_COMPONENT_CATEGORIES,
    drop_near_duplicate_titles,
    recipe_directions,
)
from app.ai.agents.flavor_claims import unlisted_flavors
from app.ai.agents.food_labels import FoodLabels
from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.limits import DEFAULT_BATCH_CEILING, MAX_BATCH_CEILING
from app.ai.agents.models import (
    Recipe,
    RecipeGenerationResponse,
    RecipeIngredient,
    recipe_batch_model,
)
from app.ai.agents.slots import SlotReviewer, write_slots
from app.ai.agents.state import (
    GenerationResult,
    InventoryAnalysis,
    QualityResult,
    RecipeSteering,
    RetrievalResult,
    SteeringExample,
    UsableItem,
)
from app.ai.llm.errors import ProviderError
from app.ai.llm.protocol import LLMProvider
from app.ai.llm.providers import GEMINI_MIN_DEADLINE_SECONDS
from app.ai.llm.retry import PipelineDeadline
from app.ai.prompts.loader import PromptTemplate, load_prompt
from app.ai.rag.vector_store import (
    DEFAULT_MATCH_LIMIT,
    DEFAULT_MATCH_THRESHOLD,
    RetrievedRecipe,
)
from app.inventory.food_facts import FoodLine
from app.inventory.units import (
    Exact,
    FoodFacts,
    convertible_units,
    normalize_unit,
    to_stock,
)

EXPIRING_WITHIN_DAYS = 5
MAX_QUALITY_RETRIES = 1
GENERATION_DOCS_CEILING = 5
_GROUNDING_CHECK_SECONDS = 1.0
# Generation calls stop this long before the pipeline deadline so the meal
# review can start: Gemini rejects a request deadline under its minimum.
MEAL_REVIEW_RESERVE_SECONDS = GEMINI_MIN_DEADLINE_SECONDS + _GROUNDING_CHECK_SECONDS
# A rewrite starts only when its generation call and its meal review can
# both still get Gemini's minimum deadline.
QUALITY_RETRY_MIN_BUDGET_SECONDS = (
    MEAL_REVIEW_RESERVE_SECONDS + GEMINI_MIN_DEADLINE_SECONDS
)
# Embedding every pantry item name blurs the retrieval query, so only the
# highest-priority names are embedded.
RETRIEVAL_QUERY_TERM_LIMIT = 30
_QUERY_TERM_SEPARATOR = re.compile(r"[^\w]+", flags=re.UNICODE)
# Mirrors COPIED_STEP_PREFIX in mobile/lib/recipe-format.ts. A bare number
# needs ":", "." or ")" after it, so "2 eggs" and "2-inch pieces" stay.
_COPIED_STEP_PREFIX = re.compile(
    r"^\s*(?:step\s*\d+\s*[:.)\-–—]?|\d+\s*[:.)])\s*", flags=re.IGNORECASE
)
_DECIMAL_NUMBER = re.compile(r"\d*\.\d")
_SPOKEN_AMOUNT = re.compile(
    r"^\s*(?P<whole>\d+)?\s*(?P<fraction>[¼½¾⅓⅔⅛]|\d+/\d+)?\s*(?P<unit>[^\d(,]*)"
)
_GLYPHS = {"¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125}
_USABLE_ITEMS = TypeAdapter(list[UsableItem])


class RecipeRetrieverPort(Protocol):
    """The retrieval seam required by the graph node."""

    async def search(
        self,
        query: str,
        *,
        limit: int,
        match_threshold: float,
        deadline: PipelineDeadline | None,
    ) -> list[RetrievedRecipe]: ...


def analyze_inventory(
    state: Mapping[str, Any],
    *,
    today: date | None = None,
) -> InventoryAnalysis:
    """Turn the kitchen's foods into usable items and retrieval terms.

    ``state["inventory"]`` holds one ``FoodLine`` mapping per food. Foods with
    no unexpired stock, and foods the cook's diet leaves out
    (``requested_diet``), never reach the generator. Each usable item lists the
    units the converter can turn into a number for that food. Foods expiring
    today through five days from ``today`` are placed first and carry an
    explicit ``is_expiring`` flag for downstream prompt and UI work. The
    retrieval query lists expiring foods, then main components, then the rest,
    capped at ``RETRIEVAL_QUERY_TERM_LIMIT`` names.

    ``state["kitchen_basics"]`` passes through minus any basic the diet
    leaves out and any the kitchen also stocks as a usable food (see
    ``KitchenBasics.without``).

    Raises:
        ValueError: When the inventory is not a sequence or a line is not a
            valid ``FoodLine``.
    """
    reference_date = today or date.today()
    basics: KitchenBasics = state["kitchen_basics"]
    diet = requested_diet(state.get("preferences", {}))
    if diet is not None:
        basics = KitchenBasics(name for name in basics.names if diet.allows(name))
    raw_inventory = state.get("inventory", [])
    if not isinstance(raw_inventory, Sequence) or isinstance(
        raw_inventory, (str, bytes)
    ):
        raise ValueError("Recipe state inventory must be a sequence")

    candidates: list[tuple[tuple[int, int, int], UsableItem]] = []
    query_candidates: list[tuple[tuple[int, int, int], str]] = []
    for index, raw_food in enumerate(raw_inventory):
        try:
            food = FoodLine.model_validate(raw_food)
        except ValidationError as exc:
            raise ValueError(f"Invalid recipe inventory line: {exc}") from exc
        if food.available <= 0:
            continue
        if diet is not None and not diet.allows(food.name, food.category):
            continue

        days_until_expiration = (
            (food.next_expiry - reference_date).days
            if food.next_expiry is not None
            else None
        )
        is_expiring = days_until_expiration is not None and (
            0 <= days_until_expiration <= EXPIRING_WITHIN_DAYS
        )
        usable_item: UsableItem = {
            "id": food.id,
            "name": food.name,
            "quantity": food.available,
            "unit": food.stock_unit,
            "units": list(convertible_units(food.facts)),
            "lot_count": food.lot_count,
            "expiration_date": food.next_expiry,
            "days_until_expiration": days_until_expiration,
            "is_expiring": is_expiring,
            "food": food.model_dump(mode="json"),
        }

        priority = 0 if is_expiring else 1
        days_priority = (
            days_until_expiration
            if days_until_expiration is not None and is_expiring
            else 0
        )
        candidates.append(((priority, days_priority, index), usable_item))
        if is_expiring:
            query_priority = 0
        elif _is_main_component(food.category):
            query_priority = 1
        else:
            query_priority = 2
        query_candidates.append(
            ((query_priority, days_priority, index), normalize_query_term(food.name))
        )

    candidates.sort(key=lambda candidate: candidate[0])
    query_candidates.sort(key=lambda candidate: candidate[0])
    usable_items = [candidate[1] for candidate in candidates]
    query_terms = _unique_terms(candidate[1] for candidate in query_candidates)
    return {
        "usable_items": usable_items,
        "query_terms": query_terms[:RETRIEVAL_QUERY_TERM_LIMIT],
        "kitchen_basics": basics.without(item["name"] for item in usable_items),
    }


async def retrieve_recipes(
    state: Mapping[str, Any],
    retriever: RecipeRetrieverPort,
    *,
    limit: int = DEFAULT_MATCH_LIMIT,
    match_threshold: float = DEFAULT_MATCH_THRESHOLD,
    deadline: PipelineDeadline | None = None,
) -> RetrievalResult:
    """Embed the analyzed query and return the highest-ranked recipe matches."""
    raw_terms = state.get("query_terms", [])
    if not isinstance(raw_terms, Sequence) or isinstance(raw_terms, (str, bytes)):
        raise ValueError("Recipe state query_terms must be a sequence")

    if any(not isinstance(term, str) for term in raw_terms):
        raise ValueError("Recipe state query_terms must contain strings")
    query_terms = _unique_terms(normalize_query_term(term) for term in raw_terms)
    if not query_terms:
        return {"retrieved_recipes": []}

    recipes = await retriever.search(
        " ".join(query_terms),
        limit=limit,
        match_threshold=match_threshold,
        deadline=deadline,
    )
    return {"retrieved_recipes": recipes}


async def generate_recipes(
    state: Mapping[str, Any],
    provider: LLMProvider,
    *,
    prompt: PromptTemplate | None = None,
    deadline: PipelineDeadline | None = None,
    review: SlotReviewer | None = None,
    quality_retry_limit: int = MAX_QUALITY_RETRIES,
    retry_only_when_no_valid: bool = False,
    on_kept: Callable[[Recipe], None] | None = None,
    stop: asyncio.Event | None = None,
) -> GenerationResult:
    """Generate a batch with one concurrent provider call per recipe.

    Every call gets the same system instruction, schema and kitchen prompt,
    so the provider can cache that shared prefix, followed by its own
    direction from ``recipe_directions`` so the calls don't all write the
    same dish. The directions shift with the number of shown titles, so a
    feed refill doesn't repeat the first page's directions. The shared prompt
    lists ``state["kitchen_basics"]``, so every call may season with them.
    It names each food and basic by its ``FoodLabels`` label, and every
    recipe is mapped back to real food ids, with a null id for each basic,
    before it is returned.

    With ``review``, each call's recipe is reviewed as soon as that call
    returns, and a rejected recipe is rewritten alone with its rejection as
    feedback (see ``write_slots``). A rewrite needs
    ``QUALITY_RETRY_MIN_BUDGET_SECONDS`` left on the deadline. Kept recipes
    are listed in the order they were kept, so the fastest come first, and
    any whose title repeats an earlier one's dish is dropped.

    Calls stop ``MEAL_REVIEW_RESERVE_SECONDS`` before the pipeline deadline
    when that still leaves them Gemini's minimum call time, so the meal
    review can still run. A call that fails or is still running then drops
    only its own recipe. A call that returns no recipe is the model saying
    the kitchen can't make a meal for its direction. A kitchen with no
    usable food or a batch ceiling of zero makes no call.

    Args:
        state: The recipe state after ``analyze_inventory``.
        provider: The model client generation runs on.
        prompt: The generation prompt, or None to load ``generate_recipes``.
        deadline: The pipeline deadline, or None to read the state's.
        review: Reviews one recipe, or None to keep every recipe unreviewed.
        quality_retry_limit: The most rewrites per rejected recipe.
        retry_only_when_no_valid: Rewrite rejected recipes only when no
            recipe in the batch was kept.
        on_kept: Called with each recipe the moment it is kept.
        stop: When set, ends the batch at once. Recipes still being written
            or reviewed are dropped.

    Returns:
        Every recipe written and the number of rewrites. With ``review``,
        also the kept recipes and the rejection reasons of the recipes that
        were not replaced.

    Raises:
        ProviderError: When at least one call fails and no recipe is kept,
            so a provider outage never reads as an empty kitchen.
        ValueError: When the state is malformed.
    """
    template = prompt or load_prompt("generate_recipes")
    batch_ceiling = _batch_ceiling(state)
    usable_items = _usable_items(state.get("usable_items", []))
    reviewed: dict[str, Any] = (
        {} if review is None else {"valid_recipes": [], "quality_feedback": None}
    )
    if not usable_items or batch_ceiling == 0:
        return {"generated_recipes": [], "retry_count": 0, **reviewed}

    basics: KitchenBasics = state["kitchen_basics"]
    labels = FoodLabels((item["id"] for item in usable_items), basics)
    request = dish_request(state.get("preferences", {}))
    shared_prompt = _generation_prompt(state, usable_items, basics, labels, request)
    response_model = recipe_batch_model(
        1,
        {item["id"]: item["units"] for item in usable_items},
        extra_units=basics.units,
    )
    active_deadline = deadline or _state_deadline(state)
    calls_deadline = _generation_deadline(active_deadline)

    async def write(direction: str, feedback: str | None) -> Recipe | None:
        retry = (
            ""
            if feedback is None
            else f"\n\nQuality feedback from the previous attempt:\n{feedback}"
        )
        return await _generate_one(
            provider,
            f"{shared_prompt}\n\n{direction}{retry}",
            response_model=response_model,
            template=template,
            labels=labels,
            deadline=calls_deadline,
        )

    kept: list[Recipe] = []

    def keep(recipe: Recipe) -> None:
        kept.append(recipe)
        if on_kept is not None:
            on_kept(recipe)

    outcomes = await write_slots(
        recipe_directions(
            usable_items,
            batch_ceiling,
            offset=_shown_title_count(state),
            dish=request.kind,
            named_dish=request.named is not None,
        ),
        write=write,
        review=review,
        quality_retry_limit=quality_retry_limit,
        retry_only_when_no_valid=retry_only_when_no_valid,
        can_retry=lambda: (
            active_deadline is None
            or active_deadline.remaining_seconds >= QUALITY_RETRY_MIN_BUDGET_SECONDS
        ),
        on_kept=keep,
        stop=stop,
    )

    failures = [outcome.failure for outcome in outcomes if outcome.failure]
    if failures and not kept:
        raise ProviderError(
            "No recipe generation call returned a recipe", cause=failures[0]
        ) from failures[0]
    if review is not None:
        reviewed = {
            "valid_recipes": drop_near_duplicate_titles(kept),
            "quality_feedback": "\n".join(
                outcome.feedback
                for outcome in outcomes
                if outcome.accepted is None and outcome.feedback
            )
            or None,
        }
    return {
        "generated_recipes": [
            recipe for outcome in outcomes for recipe in outcome.written
        ],
        "retry_count": sum(outcome.retries for outcome in outcomes),
        **reviewed,
    }


async def _generate_one(
    provider: LLMProvider,
    prompt: str,
    *,
    response_model: type[RecipeGenerationResponse],
    template: PromptTemplate,
    labels: FoodLabels,
    deadline: PipelineDeadline | None,
) -> Recipe | None:
    """Return the recipe one generation call writes, or None when it writes none."""
    response = await provider.generate(
        prompt,
        response_model=response_model,
        system_instruction=template.system,
        deadline=deadline,
        thinking=template.thinking,
    )
    recipes = RecipeGenerationResponse.model_validate(response).recipes
    return labels.resolve(recipes[0]) if recipes else None


def _shown_title_count(state: Mapping[str, Any]) -> int:
    """Return how many titles the feed has shown, which grows every refill."""
    titles = state.get("exclude_titles", [])
    if isinstance(titles, Sequence) and not isinstance(titles, (str, bytes)):
        return len(titles)
    return 0


def _generation_deadline(
    deadline: PipelineDeadline | None,
) -> PipelineDeadline | None:
    """Return the deadline generation calls share.

    The reserve applies only when it leaves the calls Gemini's minimum, so a
    late retry still makes real calls instead of all being refused.
    """
    if deadline is None or (
        deadline.remaining_seconds
        < MEAL_REVIEW_RESERVE_SECONDS + GEMINI_MIN_DEADLINE_SECONDS
    ):
        return deadline
    return deadline.ending_before(MEAL_REVIEW_RESERVE_SECONDS)


def check_quality(state: Mapping[str, Any]) -> QualityResult:
    """Keep only complete recipes grounded in the analyzed inventory.

    A recipe whose text names a seasoning its ingredients don't supply is
    rejected too, so a headnote never promises spices the cook can't find.

    An ingredient whose name breaks the cook's diet, such as "Chicken stock"
    written on the water's label, rejects the recipe.

    An ingredient that ``state["kitchen_basics"]`` supplies needs only a
    positive amount. A recipe still needs at least one inventory food. Of
    the grounded recipes, one whose title repeats an earlier one's dish is
    dropped without feedback, because the calls that wrote them could
    not see each other. An empty batch produces no quality feedback.
    """
    usable_items = _usable_items(state.get("usable_items", []))
    inventory_by_id = {item["id"]: item for item in usable_items}
    facts_by_id = {
        item["id"]: FoodLine.model_validate(item["food"]).facts for item in usable_items
    }
    basics: KitchenBasics = state["kitchen_basics"]
    diet = requested_diet(state.get("preferences", {}))
    generated = state.get("generated_recipes", [])
    if not isinstance(generated, Sequence) or isinstance(generated, (str, bytes)):
        raise ValueError("Recipe state generated_recipes must be a sequence")

    valid_recipes: list[Recipe] = []
    failures: list[str] = []
    for index, raw_recipe in enumerate(generated, start=1):
        try:
            recipe = Recipe.model_validate(raw_recipe)
        except (TypeError, ValidationError) as exc:
            failures.append(f"Recipe {index} is incomplete: {_validation_message(exc)}")
            continue

        issues = _quality_issues(recipe, inventory_by_id, facts_by_id, basics)
        if diet is not None:
            issues += _diet_issues(recipe, inventory_by_id, basics, diet)
        if issues:
            failures.append(f"Recipe '{recipe.title}': {'; '.join(issues)}")
        else:
            valid_recipes.append(_tidy_generated_recipe(recipe))

    return {
        "valid_recipes": drop_near_duplicate_titles(valid_recipes),
        "quality_feedback": "\n".join(failures) if failures else None,
    }


def normalize_query_term(value: str) -> str:
    """Case-fold and whitespace-normalize one inventory name for retrieval."""
    if not isinstance(value, str):
        raise ValueError("Recipe query terms must be strings")
    return " ".join(_QUERY_TERM_SEPARATOR.sub(" ", value.casefold()).split())


def _is_main_component(category: str | None) -> bool:
    return (
        isinstance(category, str)
        and category.strip().casefold() in MAIN_COMPONENT_CATEGORIES
    )


def _unique_terms(terms: Iterable[str]) -> list[str]:
    unique: list[str] = []
    seen: set[str] = set()
    for term in terms:
        if term and term not in seen:
            seen.add(term)
            unique.append(term)
    return unique


def _state_deadline(state: Mapping[str, Any]) -> PipelineDeadline | None:
    deadline = state.get("deadline")
    if deadline is None:
        return None
    if not isinstance(deadline, PipelineDeadline):
        raise ValueError("Recipe state deadline must be a PipelineDeadline")
    return deadline


def _usable_items(raw_items: Any) -> list[UsableItem]:
    try:
        return _USABLE_ITEMS.validate_python(raw_items)
    except ValidationError as exc:
        raise ValueError(f"Recipe state usable_items are invalid: {exc}") from exc


def _generation_prompt(
    state: Mapping[str, Any],
    usable_items: Sequence[UsableItem],
    basics: KitchenBasics,
    labels: FoodLabels,
    request: DishRequest,
) -> str:
    """Build the user prompt every call in a batch shares.

    Nothing in it differs between the calls of one batch, so the provider
    can cache it with the system instruction. Each call's direction goes
    after it. When the cook wrote words that may name a dish, the prompt
    carries ``DishRequest.rule`` as its dish rule.
    """
    dish = request.kind
    asked = "" if dish == "meal" else f"The cook asked for a {dish}. "
    rule = request.rule()
    named = "" if rule is None else ", or the dish the cook named as the dish rule asks"
    lines = [
        (
            f"{asked}Suggest one {dish} this kitchen can make. It is one of "
            "several options the cook chooses between, and separate requests "
            "write the others, so follow its direction on which foods to "
            "feature: together the options use up the expiring foods without "
            "repeating one pairing. If the kitchen cannot make a real "
            f"{dish}{named}, return an empty list."
        ),
        *(() if rule is None else (f"Dish rule: {rule}",)),
        "",
        (
            "Retrieved recipes are inspiration, not templates. Do not copy them "
            "as templates."
        ),
        (
            "Use only the listed inventory, within the listed amounts. Never "
            "add untracked staples, shopping-list ingredients, or hidden "
            "garnishes."
        ),
        (
            "Every ingredient must map to one listed food. Its "
            "inventory_item_id is that food's short id, such as f1, from the "
            "start of the food's line. Write the ingredient's use_amount in "
            "whichever of that food's listed units a cook would use, such as "
            "cloves of garlic or tablespoons of oil."
        ),
        "",
        "Usable inventory:",
    ]
    lines.extend(
        _inventory_line(item, labels.label(item["id"])) for item in usable_items
    )
    lines.extend(_basics_lines(basics, labels))

    lines.extend(("", "Retrieved recipe inspiration:"))
    retrieved_recipes = state.get("retrieved_recipes", [])
    rendered_retrieval = False
    if isinstance(retrieved_recipes, Sequence) and not isinstance(
        retrieved_recipes, (str, bytes)
    ):
        for recipe in retrieved_recipes[:GENERATION_DOCS_CEILING]:
            if isinstance(recipe, RetrievedRecipe):
                title = recipe.title
                content = recipe.content
                similarity = recipe.similarity
            elif isinstance(recipe, Mapping):
                title = recipe.get("title", "Untitled")
                content = recipe.get("content", "")
                similarity = recipe.get("similarity", "unknown")
            else:
                continue
            lines.append(f"- {title} ({similarity}): {content}")
            rendered_retrieval = True
    if not rendered_retrieval:
        lines.append("- None")

    lines.extend(("", "Session preferences:"))
    lines.append(_json_value(state.get("preferences", {})))

    exclude_titles = state.get("exclude_titles", [])
    if isinstance(exclude_titles, Sequence) and not isinstance(
        exclude_titles, (str, bytes)
    ):
        lines.extend(("", "Do not repeat these shown titles:"))
        lines.append(", ".join(str(title) for title in exclude_titles) or "None")

    lines.extend(_steering_lines(state.get("steering")))
    return "\n".join(lines)


def _basics_lines(basics: KitchenBasics, labels: FoodLabels) -> list[str]:
    """Return the prompt lines that say which untracked ingredients are allowed.

    Every sentence about kitchen basics lives here, so a household with no
    basics gets a prompt that never mentions them.
    """
    if not basics:
        return [
            "",
            "Water, salt, pepper, oil and all seasonings and fats must come "
            "from the listed inventory too.",
        ]
    return [
        "",
        "Kitchen basics, always on hand and never tracked:",
        *(f"- {labels.basic_label(name)}: {name}" for name in basics.names),
        "Kitchen basics are the one exception to listed inventory: use them "
        "freely to cook and to season the food properly. List each basic a "
        "recipe uses as an ingredient whose inventory_item_id is the basic's "
        "short id, such as k1, with an amount in a pinch, spoon, cup or ml "
        "measure, such as 1 tsp salt.",
    ]


def _steering_lines(steering: RecipeSteering | None) -> list[str]:
    if not steering or not (steering["more_like"] or steering["less_like"]):
        return []
    lines = [
        "",
        (
            "Steering from the cook. Two recipes are alike when they share at "
            "least two foods and the shared foods are at least half of all the "
            "foods the two use. Follow this steering before the direction "
            "below: change its lead or format when they disagree."
        ),
    ]
    if steering["more_like"]:
        lines.append(
            "The cook asked for more recipes like these. Make each recipe alike "
            "to one of them, while still a different dish:"
        )
        lines.extend(_steering_example(example) for example in steering["more_like"])
    if steering["less_like"]:
        lines.append(
            "The cook asked for fewer recipes like these. Do not write a recipe "
            "alike to any of them:"
        )
        lines.extend(_steering_example(example) for example in steering["less_like"])
    return lines


def _steering_example(example: SteeringExample) -> str:
    return f"- {example['title']} (uses {', '.join(example['foods'])})"


def _inventory_line(item: UsableItem, label: str) -> str:
    parts = [
        f"- {label}: {item['name']}",
        f"{_amount_text(item['quantity'])} {item['unit']}",
    ]
    if item["lot_count"] > 1:
        parts.append(f"{item['lot_count']} batches")
    if item["expiration_date"] is not None:
        urgency = ", expiring soon" if item["is_expiring"] else ""
        parts.append(f"next expires {item['expiration_date'].isoformat()}{urgency}")
    parts.append(f"units: {', '.join(item['units'])}")
    return " | ".join(parts)


def _quality_issues(
    recipe: Recipe,
    inventory_by_id: Mapping[str, UsableItem],
    facts_by_id: Mapping[str, FoodFacts],
    basics: KitchenBasics,
) -> list[str]:
    """Return why ``recipe`` is not grounded in the usable inventory.

    An ingredient must name a usable food, except one ``basics`` supplies,
    which still needs a positive amount. A food's ingredients fail together
    only when their exact conversions add up to more than its available
    stock. ``Approximate``, ``Small`` and ``AskAtCook`` amounts never reject
    a recipe, because the cook flow confirms them. A seasoning the title,
    headnote or steps name must be on the ingredient list (see
    ``unlisted_flavors``).
    """
    issues: list[str] = []
    grounded = False
    exact_by_id: dict[str, Decimal] = {}
    for ingredient in recipe.ingredients:
        amount = ingredient.use_amount
        if amount is None:
            issues.append(f"ingredient '{ingredient.name}' is missing use_amount")
        elif amount <= 0:
            issues.append(f"ingredient '{ingredient.name}' has an invalid use_amount")

        if basics.supplies(ingredient):
            continue
        item_id = ingredient.inventory_item_id
        if item_id is None:
            issues.append(f"ingredient '{ingredient.name}' is not mapped to inventory")
            continue
        item = inventory_by_id.get(item_id)
        if item is None:
            issues.append(
                f"ingredient '{ingredient.name}' references missing inventory "
                f"id '{item_id}'"
            )
            continue
        grounded = True
        if amount is None or amount <= 0:
            continue
        conversion = to_stock(
            Decimal(str(amount)),
            ingredient.unit,
            facts_by_id[item_id],
        )
        if isinstance(conversion, Exact):
            exact_by_id[item_id] = (
                exact_by_id.get(item_id, Decimal(0)) + conversion.amount
            )
    for item_id, needed in exact_by_id.items():
        item = inventory_by_id[item_id]
        if needed > Decimal(str(item["quantity"])):
            issues.append(
                f"ingredients using {item['name']} need "
                f"{_amount_text(needed)} {item['unit']} in total, more than the "
                f"available {_amount_text(item['quantity'])} {item['unit']}"
            )
    if not grounded:
        issues.append("recipe has no grounded inventory ingredients")
    flavors = unlisted_flavors(recipe)
    if flavors:
        issues.append(
            f"the text names {', '.join(flavors)}, which no ingredient supplies; "
            "describe only the listed ingredients"
        )
    return issues


def _foods_it_may_stand_for(
    ingredient: RecipeIngredient,
    inventory_by_id: Mapping[str, UsableItem],
    basics: KitchenBasics,
) -> list[tuple[str, str | None]]:
    """Return the name and category of each food ``ingredient`` may stand for.

    A kitchen basic's ingredient has no id, so it may be any of ``basics``.
    """
    if basics.supplies(ingredient):
        return [(name, None) for name in basics.names]
    item = inventory_by_id.get(ingredient.inventory_item_id or "")
    return [] if item is None else [(item["name"], item["food"].get("category"))]


def _diet_issues(
    recipe: Recipe,
    inventory_by_id: Mapping[str, UsableItem],
    basics: KitchenBasics,
    diet: Diet,
) -> list[str]:
    """Return why ``recipe`` breaks ``diet``, one reason per ingredient."""
    issues: list[str] = []
    for ingredient in recipe.ingredients:
        foods = _foods_it_may_stand_for(ingredient, inventory_by_id, basics)
        if foods and not any(diet.allows_as(ingredient.name, *food) for food in foods):
            issues.append(
                f"ingredient '{ingredient.name}' does not fit a {diet.name} diet"
            )
    return issues


def _tidy_generated_recipe(recipe: Recipe) -> Recipe:
    """Fix the slips a grounded recipe should not be dropped for.

    The model sometimes numbers steps despite the prompt, and a step's
    ``uses`` may name a food the recipe does not list. Ingredients
    are put in order of first use, because the model's order drifts. A spoken
    amount that is a decimal or disagrees with ``use_amount`` is dropped,
    because the cook flow deducts ``use_amount`` and the app formats it
    instead. Active time is capped at total time.
    """
    listed = {item.inventory_item_id for item in recipe.ingredients}
    steps = [
        step.model_copy(
            update={
                "instruction": _COPIED_STEP_PREFIX.sub("", step.instruction, count=1)
                or step.instruction,
                "uses": [food_id for food_id in step.uses if food_id in listed],
            }
        )
        for step in recipe.steps
    ]
    first_use: dict[str, int] = {}
    for index, step in enumerate(steps):
        for food_id in step.uses:
            first_use.setdefault(food_id, index)
    ingredients = sorted(
        (
            item
            if _spoken_amount_fits(item)
            else item.model_copy(update={"display_amount": None})
            for item in recipe.ingredients
        ),
        key=lambda item: first_use.get(item.inventory_item_id or "", len(steps)),
    )
    active = recipe.active_minutes
    if active is not None and recipe.total_minutes is not None:
        active = min(active, recipe.total_minutes)
    return recipe.model_copy(
        update={"steps": steps, "ingredients": ingredients, "active_minutes": active}
    )


def _spoken_amount_fits(item: RecipeIngredient) -> bool:
    """Return whether ``display_amount`` can be shown in place of ``use_amount``.

    It fits when it has no decimal and, if it starts with a number in the
    ingredient's own unit (or no unit), that number is within rounding of
    ``use_amount``. A spoken amount in another unit, such as "1 cup" for
    200 g, is trusted.
    """
    spoken = item.display_amount
    if spoken is None:
        return True
    if _DECIMAL_NUMBER.search(spoken):
        return False
    match = _SPOKEN_AMOUNT.match(spoken)
    if match is None or item.use_amount is None:
        return True
    whole, fraction, unit = match.group("whole", "fraction", "unit")
    if whole is None and fraction is None:
        return True
    unit = unit.strip()
    if unit and normalize_unit(unit) != normalize_unit(item.unit):
        return True
    value = float(whole or 0)
    if fraction in _GLYPHS:
        value += _GLYPHS[fraction]
    elif fraction:
        numerator, denominator = fraction.split("/")
        value += int(numerator) / int(denominator) if int(denominator) else 0
    return abs(value - item.use_amount) <= max(0.07, 0.1 * item.use_amount)


def _amount_text(value: float | Decimal) -> str:
    """Show an amount to at most three decimals, never in exponent form."""
    rounded = Decimal(str(value)).quantize(Decimal("0.001"))
    return f"{rounded.normalize():f}"


def _batch_ceiling(state: Mapping[str, Any]) -> int:
    value = state.get("batch_ceiling", DEFAULT_BATCH_CEILING)
    if (
        not isinstance(value, int)
        or isinstance(value, bool)
        or value < 0
        or value > MAX_BATCH_CEILING
    ):
        raise ValueError(
            f"Recipe batch_ceiling must be an integer between 0 and {MAX_BATCH_CEILING}"
        )
    return value


def _json_value(value: Any) -> str:
    try:
        return json.dumps(value, sort_keys=True, default=str)
    except (TypeError, ValueError):
        return str(value)


def _validation_message(error: ValidationError | TypeError) -> str:
    if isinstance(error, TypeError):
        return str(error)
    first_error = error.errors()[0]
    location = ".".join(str(part) for part in first_error.get("loc", ()))
    message = str(first_error.get("msg", "invalid value"))
    return f"{location}: {message}" if location else message
