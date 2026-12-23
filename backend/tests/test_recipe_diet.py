"""Recipes follow the diet the cook picked, from the kitchen to the review."""

from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import date, timedelta
from typing import Any

import pytest

from app.ai.agents.graph import build_recipe_graph
from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.meal_quality import MealCheck
from app.ai.rag.vector_store import RetrievedRecipe
from tests.recipe_fakes import MealFakeProvider, batch_responses, model_answer

BASICS = KitchenBasics(["Salt", "Olive oil", "Water"])


def _food(name: str, category: str | None, expires_in: int = 60) -> dict[str, Any]:
    return {
        "id": name.lower().replace(" ", "-"),
        "name": name,
        "available": 800,
        "stock_base": "g",
        "category": category,
        "next_expiry": (date.today() + timedelta(days=expires_in)).isoformat(),
    }


NOT_VEGAN = [
    _food("Chicken thighs", "Meat & Seafood", 1),
    _food("Ground beef", "Meat & Seafood", 1),
    _food("Salmon fillets", "Meat & Seafood", 1),
    _food("Greek yogurt", "Dairy & Eggs", 1),
    _food("Milk", "Dairy & Eggs", 1),
    _food("Butter", "Dairy & Eggs"),
    _food("Cheddar cheese", "Dairy & Eggs"),
    _food("Eggs", "Dairy & Eggs"),
    _food("Vanilla ice cream", "Frozen"),
]
VEGAN = [
    _food("Baby spinach", "Produce", 2),
    _food("Bell peppers", "Produce", 2),
    _food("Broccoli", "Produce", 3),
    _food("Cilantro", "Produce", 3),
    _food("Bananas", "Produce", 4),
    _food("Sourdough bread", "Grains & Bread", 4),
    _food("Black beans", "Canned Goods"),
    _food("Diced tomatoes", "Canned Goods"),
    _food("Carrots", "Produce"),
    _food("Garlic", "Produce"),
    _food("Lemons", "Produce"),
    _food("Onions", "Produce"),
    _food("Frozen peas", "Frozen"),
    _food("Jasmine rice", "Grains & Bread"),
    _food("Rolled oats", "Grains & Bread"),
    _food("Spaghetti", "Grains & Bread"),
    _food("Dijon mustard", "Condiments"),
    _food("Soy sauce", "Condiments"),
    _food("Avocado oil", "Condiments"),
    _food("Coffee", "Beverages"),
    _food("Orange juice", "Beverages"),
]
KITCHEN = NOT_VEGAN + VEGAN


class _QueryRecorder:
    def __init__(self) -> None:
        self.queries: list[str] = []

    async def search(self, query: str, **_: Any) -> list[RetrievedRecipe]:
        self.queries.append(query)
        return []


async def _cook(
    preferences: Any,
    provider: MealFakeProvider,
    *,
    inventory: Sequence[dict[str, Any]] = KITCHEN,
    basics: KitchenBasics = BASICS,
    retriever: _QueryRecorder | None = None,
) -> dict[str, Any]:
    graph = build_recipe_graph(provider, retriever or _QueryRecorder())
    return await graph.ainvoke(
        {
            "inventory": inventory,
            "kitchen_basics": basics,
            "preferences": preferences,
            "batch_ceiling": 5,
        }
    )


def _generation_prompts(provider: MealFakeProvider) -> list[str]:
    return [
        call["prompt"]
        for call in provider.calls
        if call["response_model"] is not MealCheck
    ]


def _bean_bowl(
    *extra: dict[str, Any],
    preferences: dict[str, Any],
    title: str = "Black Bean Rice Bowl",
) -> dict[str, Any]:
    recipe = {
        "title": title,
        "cook_time_minutes": 20,
        "servings": 2,
        "ingredients": [
            {
                "name": name,
                "inventory_item_id": name.lower().replace(" ", "-"),
                "use_amount": 300,
                "unit": "g",
            }
            for name in ("Black beans", "Jasmine rice")
        ],
        "steps": ["Cook the rice.", "Warm the beans and serve."],
    }
    answer = model_answer(recipe, KITCHEN, BASICS, preferences)
    return {**answer, "ingredients": [*answer["ingredients"], *extra]}


@pytest.mark.asyncio
async def test_a_vegan_kitchen_offers_the_model_only_its_vegan_foods() -> None:
    preferences = {"meal": "Dinner", "diet": "Vegan"}
    provider = MealFakeProvider(batch_responses(_bean_bowl(preferences=preferences)))
    retriever = _QueryRecorder()

    result = await _cook(preferences, provider, retriever=retriever)

    prompts = _generation_prompts(provider)
    assert len(prompts) == 5
    for food in NOT_VEGAN:
        assert not any(food["name"] in prompt for prompt in prompts)
        assert food["name"].lower() not in retriever.queries[0]
    for food in VEGAN:
        assert all(f": {food['name']} | " in prompt for prompt in prompts)
    leads = [
        re.search(r"- Lead ingredient: (.+?)\.", prompt).group(1) for prompt in prompts
    ]
    assert leads == [food["name"] for food in VEGAN[:5]]
    [recipe] = result["valid_recipes"]
    assert [item.inventory_item_id for item in recipe.ingredients] == [
        "black-beans",
        "jasmine-rice",
    ]


@pytest.mark.asyncio
async def test_a_kitchen_basic_that_breaks_the_diet_is_not_offered() -> None:
    provider = MealFakeProvider(batch_responses())

    await _cook(
        {"diet": "Vegan"},
        provider,
        inventory=VEGAN,
        basics=KitchenBasics(["Salt", "Butter", "Olive oil"]),
    )

    prompt = _generation_prompts(provider)[0]
    assert "- k1: Salt\n- k2: Olive oil\n" in prompt
    assert "Butter" not in prompt


@pytest.mark.asyncio
async def test_a_banned_food_written_on_an_allowed_label_is_rewritten() -> None:
    preferences = {"diet": "Vegan"}
    stock = {
        "name": "Chicken stock",
        "inventory_item_id": "k3",
        "use_amount": 1,
        "unit": "cup",
    }
    provider = MealFakeProvider(
        [
            {
                "recipes": [
                    _bean_bowl(stock, preferences=preferences, title="Brothy Beans")
                ]
            },
            *batch_responses(calls=4),
            {"recipes": [_bean_bowl(preferences=preferences)]},
        ]
    )

    result = await _cook(preferences, provider)

    assert [recipe.title for recipe in result["valid_recipes"]] == [
        "Black Bean Rice Bowl"
    ]
    [feedback] = [
        prompt.split("previous attempt:")[1]
        for prompt in _generation_prompts(provider)
        if "previous attempt:" in prompt
    ]
    assert "Chicken stock" in feedback
    assert "Vegan" in feedback


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("diet", "food", "category", "written"),
    [
        ("Vegan", "Vegan mayo", "Condiments", "Mayonnaise"),
        ("Vegan", "Kale", "Produce", "Kale, ribs removed"),
        ("Gluten-free", "Gluten-free penne", "Grains & Bread", "Pasta"),
        ("Keto", "Lemons", "Produce", "Lemon zest and juice"),
    ],
)
async def test_a_kitchen_food_keeps_its_recipe_whatever_the_recipe_calls_it(
    diet: str, food: str, category: str, written: str
) -> None:
    preferences = {"diet": diet}
    kitchen = [_food(food, category), _food("Broccoli", "Produce")]
    recipe = {
        "title": "Broccoli Skillet",
        "cook_time_minutes": 20,
        "servings": 2,
        "ingredients": [
            {
                "name": name,
                "inventory_item_id": _food(name, None)["id"],
                "use_amount": 300,
                "unit": "g",
            }
            for name in (food, "Broccoli")
        ],
        "steps": ["Cook the broccoli.", "Stir everything together and serve."],
    }
    answer = model_answer(recipe, kitchen, BASICS, preferences)
    answer["ingredients"][0]["name"] = written

    result = await _cook(
        preferences, MealFakeProvider(batch_responses(answer)), inventory=kitchen
    )

    [kept] = result["valid_recipes"]
    assert written in [ingredient.name for ingredient in kept.ingredients]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "written", ["Pasta water", "Pasta cooking water", "Water for the pasta"]
)
async def test_water_may_be_named_for_the_pasta_it_cooked(written: str) -> None:
    preferences = {"diet": "Gluten-free"}
    water = {
        "name": written,
        "inventory_item_id": "k3",
        "use_amount": 0.5,
        "unit": "cup",
    }
    answer = _bean_bowl(water, preferences=preferences)

    result = await _cook(preferences, MealFakeProvider(batch_responses(answer)))

    assert [recipe.title for recipe in result["valid_recipes"]] == [answer["title"]]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "diet", ["High protein", "None", "", "Pescatarian", None, 7, ["Vegan"], {"a": 1}]
)
async def test_an_answer_that_names_no_restricting_diet_changes_nothing(
    diet: Any,
) -> None:
    without = MealFakeProvider(batch_responses())
    with_answer = MealFakeProvider(batch_responses())

    await _cook({}, without)
    await _cook({"diet": diet}, with_answer)

    def prompts_after_preferences(provider: MealFakeProvider) -> list[tuple[str, str]]:
        return [
            re.fullmatch(
                r"(.*Session preferences:\n).*?(\n\n.*)", prompt, flags=re.DOTALL
            ).groups()
            for prompt in _generation_prompts(provider)
        ]

    assert prompts_after_preferences(with_answer) == prompts_after_preferences(without)
    assert "Lead ingredient: Chicken thighs" in _generation_prompts(with_answer)[0]
