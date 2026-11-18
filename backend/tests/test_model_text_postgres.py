"""Check that cleaned model text is text PostgreSQL stores, opt-in locally.

Set FRESHPLATE_TEST_POSTGRES_DSN to a local administrator connection. The
queries only cast literals, so they touch no table.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from types import SimpleNamespace
from typing import Any

import pytest

from app.ai.agents.models import Recipe
from app.ai.llm.providers import GeminiProvider

DSN = os.environ.get("FRESHPLATE_TEST_POSTGRES_DSN", "")
pytestmark = pytest.mark.skipif(
    not DSN or shutil.which("psql") is None,
    reason="Requires a disposable local PostgreSQL and psql",
)

# A recipe as Gemini wrote it in a live eval run, with U+0000 for the é.
_GEMINI_TEXT = (
    '{"title":"Saut\\u0000ed Chickpeas and Spinach","cook_time_minutes":15,'
    '"servings":2,"ingredients":[{"name":"Chickpeas","inventory_item_id":"f1",'
    '"use_amount":1,"unit":"can"}],"steps":[{"instruction":"Cook\\nSaut\\u0000e '
    'the chickpeas."}]}'
)


class _Models:
    async def generate_content(self, **kwargs: Any) -> Any:
        del kwargs
        return SimpleNamespace(text=_GEMINI_TEXT)


def _cast_to_jsonb(text: str) -> subprocess.CompletedProcess[str]:
    literal = "'" + text.replace("'", "''") + "'"
    return subprocess.run(
        ["psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", DSN],
        input=f"SELECT ({literal}::jsonb)->>'title';",
        text=True,
        capture_output=True,
        timeout=10,
    )


def test_raw_gemini_text_with_nul_fails_as_jsonb() -> None:
    result = _cast_to_jsonb(_GEMINI_TEXT)

    assert result.returncode != 0
    assert "unsupported Unicode escape sequence" in result.stderr


@pytest.mark.asyncio
async def test_recipe_from_the_provider_saves_as_jsonb() -> None:
    provider = GeminiProvider(
        api_key="test-key",
        client=SimpleNamespace(aio=SimpleNamespace(models=_Models())),
    )

    recipe = await provider.generate("Write a recipe", response_model=Recipe)
    result = _cast_to_jsonb(recipe.model_dump_json())

    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "Sauted Chickpeas and Spinach"
