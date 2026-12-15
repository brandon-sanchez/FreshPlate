"""Fakes and app wiring shared by the recipe feed's HTTP-seam tests."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import FastAPI

from app.ai.agents.kitchen_basics import KitchenBasics
from app.ai.rag.vector_store import RetrievedRecipe
from app.api.images import get_image_service
from app.api.recipes import (
    get_food_line_source,
    get_recipe_feed_store,
    get_recipe_provider,
    get_recipe_retriever,
)
from app.services.image_service import ImageService
from app.services.recipe_feed_store import RecipeFeedSession, RecipeFeedStoreError
from tests.conftest import FakeFoodLineSource, SigningKey
from tests.image_fakes import POLICY, FakeStore
from tests.image_fakes import FakeProvider as FakeImageProvider
from tests.recipe_fakes import NO_BASICS, model_answer


def auth_headers(signing_key: SigningKey) -> dict[str, str]:
    return {"Authorization": f"Bearer {signing_key.sign()}"}


def feed_inventory() -> list[dict[str, Any]]:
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


def feed_recipe(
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
    return model_answer(recipe, feed_inventory(), basics)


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

    async def set_recipe_steps(self, user_id, session_id, recipe):
        if await self.get_session(user_id, session_id) is None:
            return None
        items = self.items[session_id]
        for index, stored in enumerate(items):
            if stored.recipe_id == recipe.recipe_id:
                if stored.steps_status != "ready":
                    items[index] = recipe
                return items[index]
        return None


def install_images(app: FastAPI, store: FakeStore, provider: Any = None) -> None:
    policy = POLICY.model_copy(
        update={"monthly_cap_microusd": 10_000, "user_monthly_cap_microusd": 10_000}
    )
    images = ImageService(store, provider or FakeImageProvider(), policy)
    app.dependency_overrides[get_image_service] = lambda: images


def install_dependencies(
    app: FastAPI,
    provider: Any,
    retriever: Any,
    store: InMemoryRecipeFeedStore,
    inventory: list[dict[str, Any]] | None = None,
    basics: list[str] | None = None,
) -> None:
    foods = FakeFoodLineSource(
        feed_inventory() if inventory is None else inventory, basics
    )
    app.dependency_overrides[get_food_line_source] = lambda: foods
    app.dependency_overrides[get_recipe_provider] = lambda: provider
    app.dependency_overrides[get_recipe_retriever] = lambda: retriever
    app.dependency_overrides[get_recipe_feed_store] = lambda: store
    install_images(app, FakeStore())
