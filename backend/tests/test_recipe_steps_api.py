"""HTTP-seam tests for a feed recipe's steps status and its steps endpoint."""

from __future__ import annotations

from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.ai.llm.errors import ProviderError
from app.main import create_app
from app.services.recipe_feed_store import RecipeFeedStoreError
from tests.conftest import HOUSEHOLD_ID, SigningKey
from tests.recipe_fakes import MealFakeProvider, batch_responses
from tests.recipe_feed_support import (
    InMemoryRecipeFeedStore,
    StubRetriever,
    auth_headers,
    feed_recipe,
    install_dependencies,
)

_REJECTED = {"unlisted_foods": [], "coherent_method": False}


class Feed:
    """One app with a feed session of ``titles``, driven as its owner."""

    def __init__(
        self,
        signing_key: SigningKey,
        *titles: str,
        store: InMemoryRecipeFeedStore | None = None,
        **provider_options: Any,
    ) -> None:
        self.provider = MealFakeProvider(
            batch_responses(*(feed_recipe(title) for title in titles)),
            **provider_options,
        )
        self.store = store or InMemoryRecipeFeedStore()
        self.headers = auth_headers(signing_key)
        app: FastAPI = create_app()
        install_dependencies(app, self.provider, StubRetriever(), self.store)
        self.client = TestClient(app)
        first = self.client.post(
            "/api/recipes/sessions",
            headers=self.headers,
            json={"household_id": HOUSEHOLD_ID, "preferences": {"meal": "Dinner"}},
        )
        assert first.status_code == 200
        self.first = first.json()["data"]
        self.session_id = self.first["session_id"]

    @property
    def stored(self) -> list[Any]:
        return self.store.items[UUID(self.session_id)]

    def forget_steps(self, title: str, status: str = "pending") -> str:
        """Store ``title`` as a card with no steps and return its recipe id."""
        index = [recipe.title for recipe in self.stored].index(title)
        self.stored[index] = self.stored[index].model_copy(
            update={"steps": [], "equipment": [], "steps_status": status}
        )
        return str(self.stored[index].recipe_id)

    def post_steps(self, recipe_id: str, headers: dict[str, str] | None = None) -> Any:
        return self.client.post(
            f"/api/recipes/sessions/{self.session_id}/recipes/{recipe_id}/steps",
            headers=headers or self.headers,
        )

    def post_page(self, cursor: str) -> Any:
        return self.client.post(
            f"/api/recipes/sessions/{self.session_id}/pages",
            headers=self.headers,
            json={"cursor": cursor, "limit": 5},
        )


@pytest.fixture
def key(signing_key: SigningKey, patch_jwks) -> SigningKey:
    patch_jwks([signing_key])
    return signing_key


def test_first_feed_cards_arrive_with_their_steps_ready(key) -> None:
    feed = Feed(key, "Recipe 1", "Recipe 2")

    cards = feed.first["recipes"]

    assert [card["steps_status"] for card in cards] == ["ready", "ready"]
    assert all(card["steps"] for card in cards)
    assert feed.provider.steps_titles == ["Recipe 1", "Recipe 2"]
    assert [recipe.steps_status for recipe in feed.stored] == ["ready", "ready"]


def test_a_card_whose_steps_could_not_be_written_is_served_as_failed(key) -> None:
    feed = Feed(
        key,
        "Recipe 1",
        "Recipe 2",
        steps={"Recipe 2": ProviderError("Gemini unavailable")},
    )

    ready, failed = feed.first["recipes"]

    assert ready["steps_status"] == "ready"
    assert (failed["steps_status"], failed["steps"]) == ("failed", [])
    assert failed["image"]["status"] == "ready"
    assert [recipe.steps_status for recipe in feed.stored] == ["ready", "failed"]


@pytest.mark.parametrize("status", ["pending", "failed"])
def test_the_steps_endpoint_writes_and_stores_a_recipes_steps(key, status) -> None:
    feed = Feed(key, "Recipe 1", "Recipe 2")
    recipe_id = feed.forget_steps("Recipe 2", status)
    calls = len(feed.provider.steps_calls)

    response = feed.post_steps(recipe_id)

    assert response.status_code == 200
    recipe = response.json()["data"]
    assert (recipe["recipe_id"], recipe["title"]) == (recipe_id, "Recipe 2")
    assert recipe["steps_status"] == "ready"
    assert [step["instruction"] for step in recipe["steps"]] == ["Cook the vegetables."]
    assert feed.stored[1].steps_status == "ready"
    assert len(feed.provider.steps_calls) == calls + 2


def test_asking_for_ready_steps_again_returns_them_without_a_model_call(key) -> None:
    feed = Feed(key, "Recipe 1")
    recipe_id = feed.forget_steps("Recipe 1")
    first = feed.post_steps(recipe_id)
    calls = len(feed.provider.steps_calls)

    again = feed.post_steps(recipe_id)

    assert again.status_code == 200
    assert again.json() == first.json()
    assert len(feed.provider.steps_calls) == calls


def test_steps_that_fail_again_answer_200_with_a_failed_recipe(key) -> None:
    feed = Feed(key, "Recipe 1", steps_judge={"Recipe 1": [_REJECTED] * 4})

    response = feed.post_steps(feed.first["recipes"][0]["recipe_id"])

    assert feed.first["recipes"][0]["steps_status"] == "failed"
    assert response.status_code == 200
    assert response.json()["data"]["steps_status"] == "failed"
    assert response.json()["data"]["steps"] == []


def test_the_steps_endpoint_hides_other_users_sessions_and_unknown_recipes(
    key,
) -> None:
    feed = Feed(key, "Recipe 1")
    recipe_id = feed.forget_steps("Recipe 1")
    stranger = {
        "Authorization": "Bearer "
        + key.sign(sub="00000000-0000-0000-0000-000000000002")
    }

    other_user = feed.post_steps(recipe_id, stranger)
    unknown = feed.post_steps(str(uuid4()))

    assert (other_user.status_code, other_user.json()["code"]) == (
        404,
        "RECIPE_FEED_NOT_FOUND",
    )
    assert (unknown.status_code, unknown.json()["code"]) == (404, "RECIPE_NOT_FOUND")
    assert feed.provider.steps_titles == ["Recipe 1"]
    assert feed.stored[0].steps_status == "pending"


class _StepsWriteFails(InMemoryRecipeFeedStore):
    async def set_recipe_steps(self, user_id, session_id, recipe):
        raise RecipeFeedStoreError("Recipe feed store timed out")


def test_steps_that_cannot_be_stored_answer_feed_unavailable(key) -> None:
    feed = Feed(key, "Recipe 1", store=_StepsWriteFails())
    recipe_id = feed.forget_steps("Recipe 1")

    response = feed.post_steps(recipe_id)

    assert (response.status_code, response.json()["code"]) == (
        503,
        "RECIPE_FEED_UNAVAILABLE",
    )


def test_a_page_writes_and_stores_the_steps_its_stored_cards_still_need(key) -> None:
    feed = Feed(key, *(f"Recipe {n}" for n in range(1, 6)))
    feed.forget_steps("Recipe 4")
    feed.forget_steps("Recipe 5", "failed")
    written_before = len(feed.provider.steps_titles)

    page = feed.post_page(feed.first["next_cursor"])

    assert page.status_code == 200
    cards = page.json()["data"]["recipes"]
    assert [(card["title"], card["steps_status"]) for card in cards] == [
        ("Recipe 4", "ready"),
        ("Recipe 5", "failed"),
    ]
    assert {card["image"]["status"] for card in cards} == {"ready"}
    assert feed.provider.steps_titles[written_before:] == ["Recipe 4"]
    assert [recipe.steps_status for recipe in feed.stored[3:]] == ["ready", "failed"]


def test_a_page_serves_a_card_as_pending_when_its_steps_cannot_be_stored(key) -> None:
    feed = Feed(key, *(f"Recipe {n}" for n in range(1, 5)), store=_StepsWriteFails())
    feed.forget_steps("Recipe 4")

    page = feed.post_page(feed.first["next_cursor"])

    assert page.status_code == 200
    [card] = page.json()["data"]["recipes"]
    assert (card["steps_status"], card["steps"]) == ("pending", [])
    assert feed.stored[3].steps_status == "pending"


def test_restoring_a_feed_reports_each_cards_stored_steps_status(key) -> None:
    feed = Feed(key, "Recipe 1", "Recipe 2")
    feed.forget_steps("Recipe 2")
    calls = len(feed.provider.steps_calls)

    latest = feed.client.get("/api/recipes/sessions/latest", headers=feed.headers)

    assert latest.status_code == 200
    assert [card["steps_status"] for card in latest.json()["data"]["recipes"]] == [
        "ready",
        "pending",
    ]
    assert len(feed.provider.steps_calls) == calls
