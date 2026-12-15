"""Count the Gemini calls and tokens an eval run spends."""

from __future__ import annotations

import logging
from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
from statistics import median
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.ai.llm.providers import GEMINI_CALL_RECORD
from app.ai.llm.providers import logger as provider_logger


class ModelUsage(BaseModel):
    """Gemini calls for one response model, with their summed token counts.

    Attributes:
        response_model: The structured output the calls asked for, such as
            ``JudgeResult``. It tells generation, meal review and judge
            calls apart.
        calls: Calls made, failed ones included.
        failed_calls: Calls that returned an error. Their tokens log as
            zero.
        prompt_tokens, output_tokens, thinking_tokens: Token totals as
            Gemini reported them. Thinking tokens bill at the output rate.
        median_seconds: The median time Gemini took to answer the calls
            that succeeded, or None when none succeeded. A retried call
            counts once per attempt, as ``GeminiProvider`` logs it.
    """

    model_config = ConfigDict(extra="forbid")

    response_model: str
    calls: int
    failed_calls: int
    prompt_tokens: int
    output_tokens: int
    thinking_tokens: int
    median_seconds: float | None


class _CallRecorder(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.INFO)
        self.calls: list[Mapping[str, Any]] = []

    def emit(self, record: logging.LogRecord) -> None:
        call = getattr(record, GEMINI_CALL_RECORD, None)
        if isinstance(call, Mapping):
            self.calls.append(call)


@contextmanager
def recorded_gemini_calls() -> Iterator[list[Mapping[str, Any]]]:
    """Collect the call records ``GeminiProvider`` logs inside the block.

    Yields:
        A list that fills with one mapping per Gemini call. Embedding calls
        are not included, because the embedding client logs no usage.
    """
    logger = provider_logger
    recorder = _CallRecorder()
    level = logger.level
    logger.addHandler(recorder)
    # The provider logs at INFO, which the default WARNING level drops
    # before any handler sees it.
    logger.setLevel(logging.INFO)
    try:
        yield recorder.calls
    finally:
        logger.removeHandler(recorder)
        logger.setLevel(level)


def summarize_calls(calls: Sequence[Mapping[str, Any]]) -> list[ModelUsage]:
    """Return one usage row per response model, sorted by name."""
    by_model: dict[str, list[Mapping[str, Any]]] = {}
    for call in calls:
        by_model.setdefault(str(call["response_model"]), []).append(call)
    return [_usage(name, by_model[name]) for name in sorted(by_model)]


def _usage(response_model: str, calls: Sequence[Mapping[str, Any]]) -> ModelUsage:
    answered = [call["latency_ms"] / 1000 for call in calls if call["outcome"] == "ok"]
    return ModelUsage(
        response_model=response_model,
        calls=len(calls),
        failed_calls=len(calls) - len(answered),
        prompt_tokens=sum(call["prompt_tokens"] for call in calls),
        output_tokens=sum(call["output_tokens"] for call in calls),
        thinking_tokens=sum(call["thinking_tokens"] for call in calls),
        median_seconds=round(median(answered), 1) if answered else None,
    )
