"""HTTP-seam tests for the cursor-backed recipe feed."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.agents.limits import DEFAULT_BATCH_CEILING
from app.ai.llm.errors import ProviderError
from app.ai.llm.providers import FakeProvider
from app.ai.rag.vector_store import RetrievedRecipe
from app.api.images import get_image_service
from app.api.recipes import (
    get_food_line_source,
    get_recipe_feed_store,
    get_recipe_provider,
    get_recipe_retriever,
)
from app.main import create_app
from app.services.food_lines import FoodLinesError, SupabaseFoodLineSource
from app.services.image_service import ImageService
from app.services.recipe_feed_store import RecipeFeedSession, RecipeFeedStoreError
from tests.conftest import HOUSEHOLD_ID, FakeFoodLineSource, SigningKey
from tests.image_fakes import POLICY, FakeStore
from tests.image_fakes import FakeProvider as FakeImageProvider
from tests.recipe_fakes import (
    NO_BASICS,
    WRONG_DISH,
    MealFakeProvider,
    batch_responses,
    model_answer,
)


def _auth_headers(signing_key: SigningKey) -> dict[str, str]:
    return {"Authorization": f"Bearer {signing_key.sign()}"}


def _inventory() -> list[dict[str, Any]]:
    return [
        {
            "id": "spinach",
            "name": "Baby Spinach",
            "available": 1,
            "stock_base": "each",
            "each_label": "bag",
            "next_expiry": (date.today() + timedelta(days=2)).isoformat(),
        },
        {
            "id": "tomatoes",
            "name": "Tomatoes",
            "available": 3,
            "stock_base": "each",
            "each_label": "each",
            "next_expiry": (date.today() + timedelta(days=30)).isoformat(),
        },
    ]


_OLIVE_OIL_ID = "5b0c4e1d-8f2a-4c3b-9d6e-7a8b9c0d1e2f"
_SALT = {"name": "Salt", "inventory_item_id": None, "use_amount": 1, "unit": "tsp"}


def _recipe(
    title: str,
    *seasonings: dict[str, Any],
    basics: KitchenBasics = NO_BASICS,
) -> dict[str, Any]:
    recipe = {
        "title": title,
        "cook_time_minutes": 20,
        "servings": 2,
        "ingredients": [
            {
                "name": "Baby Spinach",
                "inventory_item_id": "spinach",
                "use_amount": 0.5,
                "unit": "bag",
            },
            *seasonings,
        ],
        "steps": ["Cook the vegetables."],
    }
    return model_answer(recipe, _inventory(), basics)




class StubRetriever:
    def __init__(self) -> None:
        self.calls: list[str] = []

    async def search(self, query: str, **_: Any) -> list[RetrievedRecipe]:
        self.calls.append(query)
        return [
            RetrievedRecipe(
                id=101,
                title="Spinach Inspiration",
                content="Cook spinach.",
                similarity=0.9,
            )
        ]


class InMemoryRecipeFeedStore:
    def __init__(self) -> None:
        self.sessions: dict[UUID, RecipeFeedSession] = {}
        self.items: dict[UUID, list[Any]] = {}

    async def create_session(
        self, session: RecipeFeedSession, *, recipes: Sequence[Any] = ()
    ) -> None:
        self.sessions[session.id] = session
        self.items[session.id] = list(recipes)

    async def get_session(
        self, user_id: str, session_id: UUID
    ) -> RecipeFeedSession | None:
        session = self.sessions.get(session_id)
        if session is None or session.user_id != user_id:
            return None
        return session

    async def get_latest_session(self, user_id: str) -> RecipeFeedSession | None:
        now = datetime.now(timezone.utc)
        live = [
            session
            for session in self.sessions.values()
            if session.user_id == user_id
            and (session.expires_at is None or session.expires_at > now)
        ]
        return live[-1] if live else None

    async def list_candidates(
        self,
        user_id: str,
        session_id: UUID,
        *,
        start_position: int,
        limit: int,
    ) -> list[Any]:
        session = await self.get_session(user_id, session_id)
        if session is None:
            return []
        return self.items[session_id][start_position : start_position + limit]

    async def claim_refill(
        self,
        user_id,
        session_id,
        *,
        expected_generation_runs,
        claim_id,
    ) -> RecipeFeedSession:
        session = await self.get_session(user_id, session_id)
        assert session is not None
        if (
            session.refill_claim_expires_at is not None
            and session.refill_claim_expires_at > datetime.now(timezone.utc)
        ) or session.generation_runs != expected_generation_runs:
            return session
        if (
            not session.has_more
            or not session.usable_items
            or session.generation_runs >= 6
        ):
            updates = {
                "has_more": False,
                "refill_claim_id": None,
                "refill_claim_expires_at": None,
            }
        else:
            updates = {
                "generation_runs": session.generation_runs + 1,
                "refill_claim_id": claim_id,
                "refill_claim_expires_at": datetime.now(timezone.utc)
                + timedelta(seconds=45),
            }
        self.sessions[session_id] = session.model_copy(update=updates)
        return self.sessions[session_id]

    async def finalize_refill(
        self,
        user_id,
        session_id,
        *,
        claim_id,
        recipes,
        exclude_titles,
        retrieval_cursor,
    ) -> RecipeFeedSession:
        session = await self.get_session(user_id, session_id)
        assert session is not None
        if session.completed_refill_claim_id == claim_id:
            return session
        if session.refill_claim_id != claim_id:
            raise RecipeFeedStoreError("Stale refill claim")
        self.items[session_id].extend(recipes)
        self.sessions[session_id] = session.model_copy(
            update={
                "candidate_count": session.candidate_count + len(recipes),
                "exclude_titles": exclude_titles,
                "retrieval_cursor": retrieval_cursor,
                "has_more": bool(recipes) and session.generation_runs < 6,
                "completed_refill_claim_id": claim_id,
                "refill_claim_id": None,
                "refill_claim_expires_at": None,
            }
        )
        return self.sessions[session_id]

    async def release_refill(self, user_id, session_id, *, claim_id):
        session = await self.get_session(user_id, session_id)
        if session and session.refill_claim_id == claim_id:
            self.sessions[session_id] = session.model_copy(
                update={
                    "refill_claim_id": None,
                    "refill_claim_expires_at": None,
                    "has_more": session.has_more and session.generation_runs < 6,
                }
            )


def _install_dependencies(
    app: FastAPI,
    provider: Any,
    retriever: Any,
    store: InMemoryRecipeFeedStore,
    inventory: list[dict[str, Any]] | None = None,
    basics: list[str] | None = None,
) -> None:
    foods = FakeFoodLineSource(
        _inventory() if inventory is None else inventory, basics
    )
    app.dependency_overrides[get_food_line_source] = lambda: foods
    app.dependency_overrides[get_recipe_provider] = lambda: provider
    app.dependency_overrides[get_recipe_retriever] = lambda: retriever
    app.dependency_overrides[get_recipe_feed_store] = lambda: store
    _install_images(app, FakeStore())


def test_first_feed_page_shows_three_photographed_cards_and_stores_the_rest(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
        ]
    )
    store = InMemoryRecipeFeedStore()
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)
    _install_images(app, FakeStore(), image_provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    data = response.json()["data"]
    assert [card["title"] for card in data["recipes"]] == [
        "Recipe 1",
        "Recipe 2",
        "Recipe 3",
    ]
    assert {card["image"]["status"] for card in data["recipes"]} == {"ready"}
    assert len(image_provider.prompts) == 3
    assert data["next_cursor"] == "3"
    assert data["ready_count"] == 5
    stored = store.items[UUID(data["session_id"])]
    assert [recipe.title for recipe in stored] == [
        f"Recipe {index}" for index in range(1, 6)
    ]


def test_next_page_photographs_the_rest_of_the_batch_without_generating_recipes(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
        ]
    )
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, FakeStore(), image_provider)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        data = first.json()["data"]
        calls_before_page = len(provider.calls)
        rest = client.post(
            f"/api/recipes/sessions/{data['session_id']}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": data["next_cursor"], "limit": 5},
        )

    assert rest.status_code == 200
    cards = rest.json()["data"]["recipes"]
    assert [card["title"] for card in cards] == ["Recipe 4", "Recipe 5"]
    assert {card["image"]["status"] for card in cards} == {"ready"}
    assert len(image_provider.prompts) == 5
    assert len(provider.calls) == calls_before_page
    assert rest.json()["data"]["next_cursor"] == "5"


def test_a_refill_page_returns_the_cards_its_batch_photographed(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(*(_recipe(f"Refill {index}") for index in range(1, 6))),
        ]
    )
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, FakeStore(), image_provider)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        refill = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    data = refill.json()["data"]
    assert [card["title"] for card in data["recipes"]] == [
        "Refill 1",
        "Refill 2",
        "Refill 3",
    ]
    assert {card["image"]["status"] for card in data["recipes"]} == {"ready"}
    assert data["next_cursor"] == "8"
    assert data["ready_count"] == 10
    assert len(image_provider.prompts) == 6


def test_initial_feed_keeps_partial_results_without_a_quality_retry(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    invalid_recipe = _recipe("Untracked recipe")
    invalid_recipe["ingredients"][0]["inventory_item_id"] = "not-in-inventory"
    provider = MealFakeProvider(
        [
            *batch_responses(_recipe("Recipe 1"), invalid_recipe),
            {"recipes": [_recipe("Retry recipe")]},
        ]
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    assert [recipe["title"] for recipe in response.json()["data"]["recipes"]] == [
        "Recipe 1"
    ]
    assert provider.unused_generations == 1


def test_initial_feed_retries_when_no_recipe_passes_quality(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    invalid_recipe = _recipe("Untracked recipe")
    invalid_recipe["ingredients"][0]["inventory_item_id"] = "not-in-inventory"
    provider = MealFakeProvider(
        [
            *batch_responses(invalid_recipe),
            {"recipes": [_recipe("Retry recipe")]},
        ]
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    assert [recipe["title"] for recipe in response.json()["data"]["recipes"]] == [
        "Retry recipe"
    ]
    assert provider.unused_generations == 0


def test_refill_returns_partial_results_without_a_second_quality_pass(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    invalid_recipe = _recipe("Untracked refill recipe")
    invalid_recipe["ingredients"][0]["inventory_item_id"] = "not-in-inventory"
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(_recipe("Recipe 9"), invalid_recipe),
            {"recipes": [_recipe("Retry recipe")]},
        ]
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        refill = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    assert refill.status_code == 200
    assert [recipe["title"] for recipe in refill.json()["data"]["recipes"]] == [
        "Recipe 9"
    ]
    assert provider.unused_generations == 1


@pytest.mark.parametrize("failing_read", ["list_food_lines", "list_kitchen_basics"])
def test_feed_session_is_unavailable_when_the_kitchen_cannot_be_read(
    failing_read: str,
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    async def fail(household_id: Any) -> list[Any]:
        raise FoodLinesError(f"{failing_read} failed")

    patch_jwks([signing_key])
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, MealFakeProvider([]), StubRetriever(), store)
    foods = FakeFoodLineSource(_inventory())
    setattr(foods, failing_read, fail)
    app.dependency_overrides[get_food_line_source] = lambda: foods

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 503
    assert response.json()["code"] == "RECIPE_FEED_UNAVAILABLE"
    assert store.sessions == {}


def test_a_basic_that_is_not_on_hand_never_reaches_a_recipe_request(
    signing_key: SigningKey,
    patch_jwks,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    patch_jwks([signing_key])
    settings = "app.services.food_lines.settings"
    monkeypatch.setattr(f"{settings}.supabase_url", "https://project.supabase.co")
    monkeypatch.setattr(f"{settings}.supabase_publishable_key", "publishable")

    def postgrest(request: httpx.Request) -> httpx.Response:
        rows = [{"name": "Salt", "on_hand": True}, {"name": "Cumin", "on_hand": False}]
        only_on_hand = request.url.params.get("on_hand") == "is.true"
        return httpx.Response(
            200, json=[row for row in rows if row["on_hand"] or not only_on_hand]
        )

    class Kitchen(SupabaseFoodLineSource):
        async def list_food_lines(self, household_id: UUID) -> list[Any]:
            return await FakeFoodLineSource(_inventory()).list_food_lines(household_id)

    transport = httpx.MockTransport(postgrest)
    kitchen = Kitchen("user-jwt", http_client=httpx.AsyncClient(transport=transport))
    provider = MealFakeProvider(
        batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6)))
    )
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)
    app.dependency_overrides[get_food_line_source] = lambda: kitchen

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    session_id = UUID(response.json()["data"]["session_id"])
    assert store.sessions[session_id].kitchen_basics == KitchenBasics(["Salt"])
    assert any("Salt" in call["prompt"] for call in provider.calls)
    assert not any("Cumin" in call["prompt"] for call in provider.calls)


def test_feed_refills_season_with_the_basics_the_session_started_with(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    salted = _recipe(
        "Salted spinach", _SALT, basics=KitchenBasics(["Salt", "Tomatoes"])
    )
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(salted),
        ]
    )
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(
        app, provider, StubRetriever(), store, basics=["Salt", "Tomatoes"]
    )

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        refill = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    assert store.sessions[UUID(session_id)].kitchen_basics == KitchenBasics(["Salt"])
    assert refill.status_code == 200
    [recipe] = refill.json()["data"]["recipes"]
    assert recipe["title"] == "Salted spinach"
    assert recipe["match_percent"] == 100


def test_a_feed_refill_keeps_to_the_diet_the_session_started_with(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    inventory = [
        {
            "id": "eggs",
            "name": "Eggs",
            "available": 6,
            "stock_base": "each",
            "each_label": "each",
            "category": "Dairy & Eggs",
        },
        *_inventory(),
    ]
    provider = PromptRecordingProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(_recipe("Recipe 6")),
        ]
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
        inventory,
        basics=["Salt", "Butter"],
    )

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {"diet": "Vegan"}},
        )
        refill = client.post(
            f"/api/recipes/sessions/{first.json()['data']['session_id']}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    assert [card["title"] for card in refill.json()["data"]["recipes"]] == ["Recipe 6"]
    prompt = _refill_prompt(provider)
    assert "Do not repeat these shown titles:\nRecipe 1" in prompt
    assert "f1: Baby Spinach" in prompt
    assert "k1: Salt" in prompt
    assert "Eggs" not in prompt
    assert "Butter" not in prompt


def test_feed_cards_from_the_requested_kitchen_carry_ids_and_expiring_foods(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [*batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6)))]
    )
    foods = FakeFoodLineSource(_inventory())
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    app.dependency_overrides[get_food_line_source] = lambda: foods

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    assert foods.household_ids == [UUID(HOUSEHOLD_ID)]
    assert foods.basics_household_ids == [UUID(HOUSEHOLD_ID)]
    cards = response.json()["data"]["recipes"]
    assert len({UUID(card["recipe_id"]) for card in cards}) == len(cards)
    assert {card["match_percent"] for card in cards} == {100}
    assert {tuple(card["saves_expiring"]) for card in cards} == {("Baby Spinach",)}


def test_a_basic_the_household_tracks_keeps_its_food_link_on_the_card(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    oil_line = {
        "id": _OLIVE_OIL_ID,
        "name": "Olive oil",
        "available": 500,
        "stock_base": "ml",
    }
    kitchen = [*_inventory(), oil_line]
    basics = KitchenBasics(["Salt", "olive oil"])
    oiled = model_answer(
        {
            "title": "Oiled spinach",
            "cook_time_minutes": 20,
            "servings": 2,
            "ingredients": [
                {
                    "name": "Baby Spinach",
                    "inventory_item_id": "spinach",
                    "use_amount": 0.5,
                    "unit": "bag",
                },
                {
                    "name": "Olive oil",
                    "inventory_item_id": _OLIVE_OIL_ID,
                    "use_amount": 2,
                    "unit": "tbsp",
                },
            ],
            "steps": ["Cook the spinach in the oil."],
        },
        kitchen,
        basics,
    )
    provider = MealFakeProvider(
        [
            *batch_responses(
                oiled,
                *(_recipe(f"Recipe {i}", basics=basics) for i in range(2, 6)),
            )
        ]
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
        inventory=kitchen,
        basics=list(basics.names),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    card = response.json()["data"]["recipes"][0]
    assert card["title"] == "Oiled spinach"
    [oil] = [item for item in card["ingredients"] if item["name"] == "Olive oil"]
    assert oil["inventory_item_id"] == _OLIVE_OIL_ID


def test_empty_refill_ends_the_feed_with_honest_exhaustion(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    """A run that adds zero new unique cards ends the feed (ticket #44)."""
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(),
            {"recipes": [_recipe("Recipe 9")]},
        ]
    )
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        empty_refill = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )
        after_exhaustion = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    assert empty_refill.status_code == 200
    assert empty_refill.json()["data"]["recipes"] == []
    assert empty_refill.json()["data"]["next_cursor"] is None
    assert empty_refill.json()["data"]["has_more"] is False
    # The exhausted session never generates again: the third queued response
    # stays unused and the follow-up page stays empty.
    assert after_exhaustion.status_code == 200
    assert after_exhaustion.json()["data"]["recipes"] == []
    assert after_exhaustion.json()["data"]["has_more"] is False
    assert provider.unused_generations == 1


def test_session_with_zero_valid_recipes_returns_explicit_empty_state(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    """Zero survivors is a 200 with an explicit reason, never a 503."""
    patch_jwks([signing_key])
    invalid_recipe = _recipe("Untracked recipe")
    invalid_recipe["ingredients"][0]["inventory_item_id"] = "not-in-inventory"
    provider = MealFakeProvider(
        [
            *batch_responses(invalid_recipe),
            *batch_responses(invalid_recipe),
        ]
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    assert response.json()["data"]["recipes"] == []
    assert response.json()["data"]["empty_reason"] == "INVENTORY_UNSUPPORTED"
    assert response.json()["data"]["has_more"] is False
    assert response.json()["data"]["next_cursor"] is None


def test_honest_empty_session_reaches_the_empty_state_without_a_retry(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(batch_responses())
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    assert response.json()["data"]["recipes"] == []
    assert response.json()["data"]["empty_reason"] == "INVENTORY_UNSUPPORTED"


def test_a_kitchen_that_only_makes_a_side_dish_reaches_the_empty_state(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    side_dish = {
        **WRONG_DISH,
        "dish_reasoning": "Wilted spinach with tomatoes is a side dish.",
    }
    provider = MealFakeProvider(
        [
            *batch_responses(_recipe("Wilted Spinach and Tomatoes")),
            {"recipes": [_recipe("Spinach and Tomato Saute")]},
        ],
        judge={
            "Wilted Spinach and Tomatoes": side_dish,
            "Spinach and Tomato Saute": side_dish,
        },
    )
    app = create_app()
    _install_dependencies(
        app,
        provider,
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {"meal": "Dinner"}},
        )

    assert response.status_code == 200
    assert response.json()["data"]["recipes"] == []
    assert response.json()["data"]["empty_reason"] == "INVENTORY_UNSUPPORTED"


def test_session_retrieval_query_leads_with_expiring_items_then_proteins(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    retriever = StubRetriever()
    app = create_app()
    inventory = [{**item, "category": "Produce"} for item in _inventory()] + [
        {
            "id": "salmon",
            "name": "Salmon",
            "available": 400,
            "stock_base": "g",
            "category": "Meat & Seafood",
        },
    ]
    _install_dependencies(
        app,
        MealFakeProvider(batch_responses()),
        retriever,
        InMemoryRecipeFeedStore(),
        inventory,
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    assert retriever.calls == ["baby spinach salmon tomatoes"]


def test_feed_stops_generating_at_the_six_run_session_cap(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    """The session cap guards tail quality: six runs, then honest exhaustion."""
    patch_jwks([signing_key])
    responses = []
    for run in range(1, 8):
        responses.extend(
            [
                *batch_responses(
                    *(_recipe(f"Recipe {run * 10 + index}") for index in range(1, 6))
                ),
            ]
        )
    provider = MealFakeProvider(responses)
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        cursor = first.json()["data"]["next_cursor"]
        pages = []
        while cursor is not None:
            page = client.post(
                f"/api/recipes/sessions/{session_id}/pages",
                headers=_auth_headers(signing_key),
                json={"cursor": cursor, "limit": 5},
            )
            assert page.status_code == 200
            pages.append(page.json()["data"])
            cursor = page.json()["data"]["next_cursor"]

    assert pages[-1]["has_more"] is False
    assert pages[-1]["ready_count"] == 30
    assert provider.unused_generations == 5


def test_feed_pages_from_a_server_owned_pool_before_refilling(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(_recipe("Recipe 11"), _recipe("Recipe 12")),
        ]
    )
    retriever = StubRetriever()
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, provider, retriever, store)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {"meal": "dinner"}},
        )
        session_id = first.json()["data"]["session_id"]
        second = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "2", "limit": 2},
        )
        invalid = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "6", "limit": 5},
        )
        third = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    assert first.status_code == 200
    assert [recipe["title"] for recipe in first.json()["data"]["recipes"]] == [
        "Recipe 1",
        "Recipe 2",
        "Recipe 3",
    ]
    assert first.json()["data"]["next_cursor"] == "3"

    assert second.status_code == 200
    assert [recipe["title"] for recipe in second.json()["data"]["recipes"]] == [
        "Recipe 3",
        "Recipe 4",
    ]
    assert retriever.calls == ["baby spinach tomatoes"]

    assert invalid.status_code == 422
    assert invalid.json()["code"] == "RECIPE_FEED_INVALID_CURSOR"

    assert third.status_code == 200
    assert [recipe["title"] for recipe in third.json()["data"]["recipes"]] == [
        "Recipe 11",
        "Recipe 12",
    ]
    assert third.json()["data"]["session_id"] == session_id
    assert provider.unused_generations == 0


class PromptRecordingProvider:
    """FakeProvider wrapper that captures each generation prompt."""

    def __init__(self, responses: list[Any]) -> None:
        self._inner = MealFakeProvider(responses)
        self.prompts: list[str] = []

    async def generate(
        self,
        prompt: str,
        *,
        response_model: Any,
        system_instruction: Any = None,
        deadline: Any = None,
        thinking: Any = None,
    ) -> Any:
        self.prompts.append(prompt)
        return await self._inner.generate(
            prompt,
            response_model=response_model,
            system_instruction=system_instruction,
            deadline=deadline,
            thinking=thinking,
        )


class PoolRetriever:
    """Return a deterministic pool larger than one generation window."""

    def __init__(self, count: int) -> None:
        self._count = count

    async def search(self, query: str, **_: Any) -> list[RetrievedRecipe]:
        return [
            RetrievedRecipe(
                id=index,
                title=f"Doc {index:02d}",
                content=f"Inspiration {index:02d}.",
                similarity=0.9,
            )
            for index in range(1, self._count + 1)
        ]


def test_refill_runs_never_reuse_grounding_docs_from_earlier_runs(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    """Each run draws the next retrieval window (tail-quality guard, #44)."""
    patch_jwks([signing_key])
    provider = PromptRecordingProvider(
        [
            *batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6))),
            *batch_responses(_recipe("Recipe 6")),
        ]
    )
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, provider, PoolRetriever(12), store)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "5", "limit": 5},
        )

    generation_prompts = [
        prompt for prompt in provider.prompts if prompt.startswith("Suggest one meal")
    ]
    assert len(generation_prompts) == 10
    initial_prompt, refill_prompt = generation_prompts[0], generation_prompts[5]
    assert "Doc 01" in initial_prompt and "Doc 05" in initial_prompt
    assert "Doc 06" not in initial_prompt
    assert "Doc 06" in refill_prompt and "Doc 10" in refill_prompt
    assert "Doc 01" not in refill_prompt and "Doc 11" not in refill_prompt


def test_feed_page_does_not_cross_user_session_boundaries(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    app = create_app()
    provider = MealFakeProvider(
        [*batch_responses(_recipe("Private recipe"))]
    )
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID},
        )
        assert first.status_code == 200
        session_id = first.json()["data"]["session_id"]
        owner = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "0", "limit": 1},
        )
        response = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers={
                "Authorization": "Bearer "
                + signing_key.sign(sub="00000000-0000-0000-0000-000000000002")
            },
            json={"cursor": "0", "limit": 1},
        )
    assert owner.status_code == 200
    assert owner.json()["data"]["recipes"][0]["title"] == "Private recipe"
    assert response.status_code == 404
    assert response.json()["code"] == "RECIPE_FEED_NOT_FOUND"


def test_feed_keeps_items_without_a_searchable_name(signing_key, patch_jwks) -> None:
    patch_jwks([signing_key])
    provider = PromptRecordingProvider(
        [*batch_responses(_recipe("Spinach dinner"))]
    )
    retriever = StubRetriever()
    store = InMemoryRecipeFeedStore()
    app = create_app()
    inventory = [
        *_inventory(),
        {"id": "emoji", "name": "🥦!!!", "available": 1, "stock_base": "g"},
    ]
    _install_dependencies(app, provider, retriever, store, inventory)
    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID},
        )
    assert response.status_code == 200
    assert retriever.calls == ["baby spinach tomatoes"]
    assert "🥦!!!" in provider.prompts[0]
    session = next(iter(store.sessions.values()))
    assert any(item["id"] == "emoji" for item in session.usable_items)


def test_early_exhaustion_is_persisted(signing_key, patch_jwks) -> None:
    patch_jwks([signing_key])
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(
        app,
        MealFakeProvider([*batch_responses(_recipe("Dinner"))]),
        StubRetriever(),
        store,
    )
    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID},
        )
        session_id = UUID(first.json()["data"]["session_id"])
        store.sessions[session_id] = store.sessions[session_id].model_copy(
            update={"usable_items": []}
        )
        response = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "1"},
        )
    assert response.json()["data"]["has_more"] is False
    assert store.sessions[session_id].has_more is False


@pytest.mark.asyncio
async def test_concurrent_refills_share_the_last_generation_run(
    signing_key,
    patch_jwks,
) -> None:
    import asyncio

    import httpx

    patch_jwks([signing_key])

    class SlowProvider(PromptRecordingProvider):
        async def generate(self, *args, **kwargs):
            await asyncio.sleep(0.1)
            return await super().generate(*args, **kwargs)

    store = InMemoryRecipeFeedStore()
    provider = SlowProvider(
        [
            *batch_responses(_recipe("Initial")),
            *batch_responses(_recipe("Last run")),
            *batch_responses(_recipe("Over budget")),
        ]
    )
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        first = await client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID},
        )
        session_id = UUID(first.json()["data"]["session_id"])
        store.sessions[session_id] = store.sessions[session_id].model_copy(
            update={"generation_runs": 5}
        )
        pages = await asyncio.gather(
            *[
                client.post(
                    f"/api/recipes/sessions/{session_id}/pages",
                    headers=_auth_headers(signing_key),
                    json={"cursor": "1"},
                )
                for _ in range(2)
            ]
        )
    assert (
        len(
            [
                prompt
                for prompt in provider.prompts
                if prompt.startswith("Suggest one meal")
            ]
        )
        == 10
    )
    assert all(page.status_code == 200 for page in pages)
    assert _without_photo_expiry(pages[0].json()) == _without_photo_expiry(
        pages[1].json()
    )
    assert store.sessions[session_id].generation_runs == 6
    assert (
        len(store.items[session_id]) == store.sessions[session_id].candidate_count == 2
    )


@pytest.mark.asyncio
async def test_a_request_that_waits_on_a_refill_returns_the_same_photographed_page(
    signing_key,
    patch_jwks,
) -> None:
    import asyncio

    import httpx

    patch_jwks([signing_key])

    class SlowProvider(PromptRecordingProvider):
        async def generate(self, *args, **kwargs):
            await asyncio.sleep(0.1)
            return await super().generate(*args, **kwargs)

    provider = SlowProvider(
        [
            *batch_responses(_recipe("Initial")),
            *batch_responses(*(_recipe(f"Refill {index}") for index in range(1, 6))),
        ]
    )
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, FakeStore(), image_provider)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        first = await client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID},
        )
        session_id = first.json()["data"]["session_id"]
        pages = await asyncio.gather(
            *[
                client.post(
                    f"/api/recipes/sessions/{session_id}/pages",
                    headers=_auth_headers(signing_key),
                    json={"cursor": "1"},
                )
                for _ in range(2)
            ]
        )

    owner, waiter = (_without_photo_expiry(page.json()) for page in pages)
    assert owner == waiter
    assert [card["title"] for card in owner["data"]["recipes"]] == [
        "Refill 1",
        "Refill 2",
        "Refill 3",
    ]
    assert {card["image"]["status"] for card in owner["data"]["recipes"]} == {
        "ready"
    }
    assert len(image_provider.prompts) == 4


def test_failed_refill_can_retry_without_refunding_its_run(signing_key, patch_jwks):
    from app.ai.llm.errors import ProviderError

    patch_jwks([signing_key])
    store = InMemoryRecipeFeedStore()
    provider = MealFakeProvider(
        [
            *batch_responses(_recipe("Initial")),
            *[ProviderError("Unavailable")] * 5,
            *batch_responses(_recipe("Retry")),
        ]
    )
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)
    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID},
        )
        session_id = UUID(first.json()["data"]["session_id"])
        failure = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "1"},
        )
        assert failure.status_code == 503
        assert store.sessions[session_id].generation_runs == 2
        assert store.sessions[session_id].refill_claim_id is None
        retry = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "1"},
        )
    assert retry.status_code == 200
    assert retry.json()["data"]["recipes"][0]["title"] == "Retry"
    assert store.sessions[session_id].generation_runs == 3


def _without_photo_expiry(body: dict[str, Any]) -> dict[str, Any]:
    for card in body["data"]["recipes"]:
        card["image"].pop("expires_at")
    return body


def _forget_stored_photo(images: FakeStore, card: dict[str, Any]) -> None:
    images.assets.pop(("recipe", card["image"]["image_key"]))


def _install_images(app: FastAPI, store: FakeStore, provider: Any = None) -> None:
    policy = POLICY.model_copy(
        update={"monthly_cap_microusd": 10_000, "user_monthly_cap_microusd": 10_000}
    )
    images = ImageService(store, provider or FakeImageProvider(), policy)
    app.dependency_overrides[get_image_service] = lambda: images


def test_feed_cards_arrive_with_their_photos(signing_key, patch_jwks) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(_recipe("Recipe 1"), _recipe("Recipe 2")),
            *batch_responses(_recipe("Recipe 3")),
        ]
    )
    feed = InMemoryRecipeFeedStore()
    images = FakeStore()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), feed)
    _install_images(app, images)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        refill = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "2", "limit": 5},
        )

    cards = first.json()["data"]["recipes"] + refill.json()["data"]["recipes"]
    assert [card["title"] for card in cards] == ["Recipe 1", "Recipe 2", "Recipe 3"]
    assert {card["image"]["status"] for card in cards} == {"ready"}
    assert all(card["image"]["url"].startswith("https://cdn.test/") for card in cards)
    assert len(images.files) == 3
    stored = feed.items[UUID(session_id)]
    assert all("image" not in recipe.model_dump() for recipe in stored)


def test_a_failed_photo_never_fails_the_feed(signing_key, patch_jwks) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider([*batch_responses(_recipe("Recipe 1"))])
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    failing = FakeImageProvider(ProviderError("down", status_code=500))
    _install_images(app, FakeStore(), failing)

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )

    assert response.status_code == 200
    [card] = response.json()["data"]["recipes"]
    assert card["image"]["status"] == "unavailable"
    assert card["image"]["reason"] == "failed"


def test_a_stored_card_gets_its_missing_photo_and_keeps_its_cached_one(
    signing_key, patch_jwks
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [*batch_responses(_recipe("Recipe 1"), _recipe("Recipe 2"))]
    )
    images = FakeStore()
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, images, image_provider)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        session_id = first.json()["data"]["session_id"]
        _forget_stored_photo(images, first.json()["data"]["recipes"][0])
        again = client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "0", "limit": 2},
        )

    cards = again.json()["data"]["recipes"]
    assert [card["image"]["status"] for card in cards] == ["ready", "ready"]
    assert [prompt for _, prompt in image_provider.prompts].count(
        image_provider.prompts[0][1]
    ) == 2
    assert len(image_provider.prompts) == 3


def _steering_session(
    signing_key: SigningKey, refill: list[dict[str, Any]]
) -> tuple[PromptRecordingProvider, FastAPI]:
    titles = ["Spinach Frittata", "Spinach Soup", "Tomato Salad"]
    provider = PromptRecordingProvider(
        [
            *batch_responses(*(_recipe(title) for title in titles)),
            *batch_responses(*refill),
        ]
    )
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    return provider, app


def _refill_prompt(provider: PromptRecordingProvider) -> str:
    return [
        prompt for prompt in provider.prompts if prompt.startswith("Suggest one meal")
    ][-1]


def test_steered_refill_asks_for_more_and_fewer_recipes_like_the_chosen_cards(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider, app = _steering_session(signing_key, [_recipe("Spinach Pie")])

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        data = first.json()["data"]
        ids = {card["title"]: card["recipe_id"] for card in data["recipes"]}
        page = client.post(
            f"/api/recipes/sessions/{data['session_id']}/pages",
            headers=_auth_headers(signing_key),
            json={
                "cursor": "3",
                "limit": 5,
                "steering": {
                    "more_like": [ids["Spinach Frittata"]],
                    "less_like": [
                        ids["Tomato Salad"],
                        "00000000-0000-4000-8000-000000000000",
                    ],
                },
            },
        )

    assert page.status_code == 200
    assert [card["title"] for card in page.json()["data"]["recipes"]] == [
        "Spinach Pie"
    ]
    steering = (
        _refill_prompt(provider)
        .split("Steering from the cook")[1]
        .split("Direction for this recipe")[0]
    )
    more, _, less = steering.partition("fewer recipes like these")
    assert "- Spinach Frittata (uses Baby Spinach)" in more
    assert "- Tomato Salad (uses Baby Spinach)" in less
    assert "Spinach Soup" not in steering
    assert "share at least two foods" in steering
    refill_calls = [
        prompt for prompt in provider.prompts if prompt.startswith("Suggest one meal")
    ][DEFAULT_BATCH_CEILING:]
    assert len(refill_calls) == DEFAULT_BATCH_CEILING
    assert all("Steering from the cook" in prompt for prompt in refill_calls)


def test_steering_examples_leave_out_kitchen_basics(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    salted = _recipe("Salted Spinach", _SALT, basics=KitchenBasics(["Salt"]))
    provider = PromptRecordingProvider(
        [
            *batch_responses(salted),
            *batch_responses(_recipe("Spinach Pie")),
        ]
    )
    app = create_app()
    _install_dependencies(
        app, provider, StubRetriever(), InMemoryRecipeFeedStore(), basics=["Salt"]
    )

    with TestClient(app) as client:
        data = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        ).json()["data"]
        page = client.post(
            f"/api/recipes/sessions/{data['session_id']}/pages",
            headers=_auth_headers(signing_key),
            json={
                "cursor": data["next_cursor"],
                "limit": 5,
                "steering": {"more_like": [data["recipes"][0]["recipe_id"]]},
            },
        )

    assert page.status_code == 200
    steering = _refill_prompt(provider).split("Steering from the cook")[1]
    assert "- Salted Spinach (uses Baby Spinach)\n" in steering


def test_unsteered_refill_prompt_has_no_steering(
    signing_key: SigningKey,
    patch_jwks,
) -> None:
    patch_jwks([signing_key])
    provider, app = _steering_session(signing_key, [_recipe("Spinach Pie")])

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        client.post(
            f"/api/recipes/sessions/{first.json()['data']['session_id']}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "3", "limit": 5},
        )

    assert "recipes like these" not in _refill_prompt(provider)


def _uuid(n: int) -> str:
    return f"00000000-0000-4000-8000-{n:012d}"


@pytest.mark.parametrize(
    "steering",
    [
        {"more_like": [_uuid(n) for n in range(4)]},
        {"less_like": [_uuid(n) for n in range(11)]},
        {"more_like": [], "less_like": [], "extra": []},
        {"more_like": ["not-a-uuid"]},
    ],
)
def test_page_request_rejects_malformed_steering(
    signing_key: SigningKey,
    patch_jwks,
    steering: dict[str, Any],
) -> None:
    patch_jwks([signing_key])
    app = create_app()
    _install_dependencies(
        app, MealFakeProvider([]), StubRetriever(), InMemoryRecipeFeedStore()
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions/00000000-0000-4000-8000-000000000000/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "0", "limit": 5, "steering": steering},
        )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("preferences", "dish"),
    [({}, "meal"), ({"meal": "Snack"}, "snack"), ({"meal": "Dessert"}, "dessert")],
)
def test_an_empty_session_names_the_dish_the_cook_asked_for(
    signing_key: SigningKey,
    patch_jwks,
    preferences: dict[str, str],
    dish: str,
) -> None:
    patch_jwks([signing_key])
    app = create_app()
    _install_dependencies(
        app,
        MealFakeProvider(batch_responses()),
        StubRetriever(),
        InMemoryRecipeFeedStore(),
    )

    with TestClient(app) as client:
        response = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": preferences},
        )

    assert response.status_code == 200
    assert response.json()["data"]["empty_reason"] == "INVENTORY_UNSUPPORTED"
    assert response.json()["data"]["requested_dish"] == dish


_LATEST_PATH = "/api/recipes/sessions/latest"


def test_latest_session_returns_its_stored_cards_without_generating(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])
    provider = PromptRecordingProvider(
        [
            *batch_responses(_recipe("Recipe 1"), _recipe("Recipe 2")),
            *batch_responses(_recipe("Recipe 3")),
        ]
    )
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, FakeStore(), image_provider)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {"meal": "Dinner"}},
        )
        session_id = first.json()["data"]["session_id"]
        client.post(
            f"/api/recipes/sessions/{session_id}/pages",
            headers=_auth_headers(signing_key),
            json={"cursor": "2", "limit": 5},
        )
        model_calls = len(provider.prompts)
        photo_calls = len(image_provider.prompts)
        latest = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))

    assert latest.status_code == 200
    data = latest.json()["data"]
    assert data["session_id"] == session_id
    assert [card["title"] for card in data["recipes"]] == [
        "Recipe 1",
        "Recipe 2",
        "Recipe 3",
    ]
    assert {card["image"]["status"] for card in data["recipes"]} == {"ready"}
    assert data["next_cursor"] == "3"
    assert data["has_more"] is True
    assert data["ready_count"] == 3
    assert data["requested_dish"] == "meal"
    assert data["preferences"] == {"meal": "Dinner"}
    assert len(provider.prompts) == model_calls
    assert len(image_provider.prompts) == photo_calls


def test_latest_session_ends_before_the_first_card_without_a_photo(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])
    provider = PromptRecordingProvider(
        [*batch_responses(*(_recipe(f"Recipe {index}") for index in range(1, 6)))]
    )
    image_provider = FakeImageProvider()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, FakeStore(), image_provider)

    with TestClient(app) as client:
        first = client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        latest = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))

    created = first.json()["data"]
    data = latest.json()["data"]
    assert data["ready_count"] > len(created["recipes"])
    assert [card["title"] for card in data["recipes"]] == [
        card["title"] for card in created["recipes"]
    ]
    assert all(card["image"]["status"] == "ready" for card in data["recipes"])
    assert data["next_cursor"] == str(len(data["recipes"]))
    assert data["has_more"] is True


def test_latest_session_never_refills_a_short_pool(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider([*batch_responses(_recipe("Recipe 1"))])
    store = InMemoryRecipeFeedStore()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), store)

    with TestClient(app) as client:
        client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        latest = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))

    assert latest.status_code == 200
    assert [card["title"] for card in latest.json()["data"]["recipes"]] == [
        "Recipe 1"
    ]
    assert latest.json()["data"]["next_cursor"] == "1"
    [session] = store.sessions.values()
    assert session.generation_runs == 1


def test_latest_session_is_the_most_recent_one(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider(
        [
            *batch_responses(_recipe("Older")),
            *batch_responses(_recipe("Newer")),
        ]
    )
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())

    with TestClient(app) as client:
        for _ in range(2):
            newest = client.post(
                "/api/recipes/sessions",
                headers=_auth_headers(signing_key),
                json={"household_id": HOUSEHOLD_ID, "preferences": {}},
            )
        latest = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))

    data = latest.json()["data"]
    assert data["session_id"] == newest.json()["data"]["session_id"]
    assert [card["title"] for card in data["recipes"]] == ["Newer"]


def test_latest_session_requires_a_jwt() -> None:
    app = create_app()
    _install_dependencies(
        app, FakeProvider(), StubRetriever(), InMemoryRecipeFeedStore()
    )

    with TestClient(app) as client:
        response = client.get(_LATEST_PATH)

    assert response.status_code == 401


def test_latest_session_hides_another_users_session(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])
    provider = MealFakeProvider([*batch_responses(_recipe("Private recipe"))])
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())

    with TestClient(app) as client:
        client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        other = client.get(
            _LATEST_PATH,
            headers={
                "Authorization": "Bearer "
                + signing_key.sign(sub="00000000-0000-0000-0000-000000000002")
            },
        )

    assert other.status_code == 200
    assert other.json() == {"data": None}


def test_latest_session_is_empty_when_none_is_live(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])
    store = InMemoryRecipeFeedStore()
    expired = RecipeFeedSession(
        id=UUID("00000000-0000-0000-0000-0000000000e1"),
        user_id="00000000-0000-0000-0000-000000000001",
        candidate_count=0,
        expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
    )
    app = create_app()
    _install_dependencies(app, FakeProvider(), StubRetriever(), store)

    with TestClient(app) as client:
        missing = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))
        store.sessions[expired.id] = expired
        store.items[expired.id] = []
        after_expiry = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))

    assert missing.status_code == 200
    assert missing.json() == {"data": None}
    assert after_expiry.json() == {"data": None}


def test_latest_session_is_unavailable_when_the_store_fails(
    signing_key: SigningKey, patch_jwks
) -> None:
    patch_jwks([signing_key])

    class FailingStore(InMemoryRecipeFeedStore):
        async def get_latest_session(self, user_id: str) -> RecipeFeedSession | None:
            raise RecipeFeedStoreError("down")

    app = create_app()
    _install_dependencies(app, FakeProvider(), StubRetriever(), FailingStore())

    with TestClient(app) as client:
        response = client.get(_LATEST_PATH, headers=_auth_headers(signing_key))

    assert response.status_code == 503
    assert response.json()["code"] == "RECIPE_FEED_UNAVAILABLE"


@pytest.mark.asyncio
async def test_a_photo_read_cut_by_the_request_deadline_stops_with_the_response(
    signing_key: SigningKey, patch_jwks, monkeypatch
) -> None:
    import asyncio

    import httpx

    from app.core.config import settings

    patch_jwks([signing_key])
    provider = MealFakeProvider([*batch_responses(_recipe("Recipe 1"))])
    images = FakeStore()
    app = create_app()
    _install_dependencies(app, provider, StubRetriever(), InMemoryRecipeFeedStore())
    _install_images(app, images)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        await client.post(
            "/api/recipes/sessions",
            headers=_auth_headers(signing_key),
            json={"household_id": HOUSEHOLD_ID, "preferences": {}},
        )
        images.signing_delay = 1.0
        monkeypatch.setattr(settings, "recipe_feed_restore_budget_seconds", 0.2)
        latest = await client.get(_LATEST_PATH, headers=_auth_headers(signing_key))
        still_running = asyncio.all_tasks() - {asyncio.current_task()}

    assert latest.status_code == 200
    assert latest.json()["data"]["recipes"] == []
    assert latest.json()["data"]["next_cursor"] == "0"
    assert still_running == set()
