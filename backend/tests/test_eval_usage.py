from types import SimpleNamespace

import pytest
from pydantic import BaseModel

from app.ai.eval.usage import recorded_gemini_calls, summarize_calls
from app.ai.llm.providers import GeminiProvider


class Answer(BaseModel):
    value: str


class OneAnswerModels:
    async def generate_content(self, **kwargs):
        return SimpleNamespace(
            text='{"value": "ok"}',
            usage_metadata=SimpleNamespace(
                prompt_token_count=120,
                cached_content_token_count=0,
                candidates_token_count=30,
                thoughts_token_count=5,
            ),
        )


def provider() -> GeminiProvider:
    client = SimpleNamespace(aio=SimpleNamespace(models=OneAnswerModels()))
    return GeminiProvider(api_key="test-key", client=client)


@pytest.mark.asyncio
async def test_gemini_calls_made_inside_the_block_are_summed_per_response_model():
    gemini = provider()

    with recorded_gemini_calls() as calls:
        await gemini.generate("Q", response_model=Answer)
        await gemini.generate("Q", response_model=Answer)
    await gemini.generate("Q", response_model=Answer)

    [usage] = summarize_calls(calls)
    assert usage.model_dump(exclude={"median_seconds"}) == {
        "response_model": "Answer",
        "calls": 2,
        "failed_calls": 0,
        "prompt_tokens": 240,
        "output_tokens": 60,
        "thinking_tokens": 10,
    }


def _call(outcome: str, latency_ms: int) -> dict:
    return {
        "response_model": "Answer",
        "outcome": outcome,
        "latency_ms": latency_ms,
        "prompt_tokens": 1,
        "output_tokens": 1,
        "thinking_tokens": 0,
    }


def test_the_median_call_time_counts_only_calls_that_answered():
    calls = [_call("ok", 3000), _call("ok", 4200), _call("error", 60000)]

    [usage] = summarize_calls(calls)

    assert (usage.failed_calls, usage.median_seconds) == (1, 3.6)
    [failed_only] = summarize_calls([_call("error", 900)])
    assert failed_only.median_seconds is None
