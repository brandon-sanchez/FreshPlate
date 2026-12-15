"""Collect the meal judge agreement set from stored feed recipes.

Usage:
    cd backend
    venv/bin/python -m scripts.collect_judge_set            # 100 feed recipes
    venv/bin/python -m scripts.collect_judge_set --size 80 --seed 7

Reads ``recipe_feed_sessions`` and ``recipe_feed_items`` from the configured
Supabase project with GET requests only, so it writes nothing there and makes
no model calls. The set keeps each recipe, its session's preferences and the
kitchen foods it uses, relabeled ``f1`` up; no user, household, session or
food ids are written. The hand-written cases in ``meal_fixtures.json`` are
added after the feed recipes, because the feed holds only recipes the judge
kept and no snack or dessert requests.

A rebuilt set can give an id to a different recipe, so the script refuses
to overwrite a set while its labels file exists unless ``--force`` is passed.
The labeling tool then asks again about every case whose recipe changed.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import httpx

from app.ai.eval.judge_set import (
    JUDGE_LABELS_PATH,
    JUDGE_SET_PATH,
    FeedRow,
    fixture_case,
    sample_feed,
    write_judge_set,
)
from app.services.supabase_rest import SupabaseRequestError, backend_headers, request

_MEAL_FIXTURES_PATH = Path(__file__).parents[1] / "app/ai/eval/meal_fixtures.json"
_PAGE_SIZE = 500
_TIMEOUT_SECONDS = 30.0


async def _read_all(
    client: httpx.AsyncClient, table: str, select: str, order: str
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    headers = backend_headers()
    while True:
        response = await request(
            client,
            "GET",
            f"rest/v1/{table}",
            headers=headers,
            timeout=_TIMEOUT_SECONDS,
            params={
                "select": select,
                "order": order,
                "limit": _PAGE_SIZE,
                "offset": len(rows),
            },
        )
        page = response.json()
        rows.extend(page)
        if len(page) < _PAGE_SIZE:
            return rows


async def read_feed_rows() -> list[FeedRow]:
    """Return every stored feed recipe joined to its session's request.

    Raises:
        SupabaseRequestError: Supabase isn't configured or a read failed.
    """
    async with httpx.AsyncClient() as client:
        sessions = await _read_all(
            client, "recipe_feed_sessions", "id,preferences,usable_items", "id"
        )
        items = await _read_all(
            client,
            "recipe_feed_items",
            "session_id,position,recipe",
            "session_id,position",
        )
    by_id = {session["id"]: session for session in sessions}
    return [
        FeedRow(
            session=item["session_id"],
            position=item["position"],
            preferences=by_id[item["session_id"]]["preferences"],
            usable_items=by_id[item["session_id"]]["usable_items"],
            recipe=item["recipe"],
        )
        for item in items
        if item["session_id"] in by_id
    ]


def main(argv: Sequence[str] | None = None) -> None:
    """Write the judge set and print how many recipes it holds from each source."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--size", type=int, default=100, help="feed recipes to keep (default: 100)"
    )
    parser.add_argument(
        "--seed", type=int, default=219, help="sampling seed (default: 219)"
    )
    parser.add_argument("--out", type=Path, default=JUDGE_SET_PATH)
    parser.add_argument("--labels", type=Path, default=JUDGE_LABELS_PATH)
    parser.add_argument(
        "--force", action="store_true", help="overwrite a set that has labels"
    )
    args = parser.parse_args(argv)
    if args.out.exists() and args.labels.exists() and not args.force:
        sys.exit(
            f"{args.labels} holds labels for {args.out}; pass --force to rebuild "
            "the set and relabel the cases whose recipe changes."
        )

    try:
        rows = asyncio.run(read_feed_rows())
    except SupabaseRequestError as exc:
        sys.exit(f"Could not read the feed: {exc}")
    feed, skipped = sample_feed(rows, size=args.size, seed=args.seed)
    fixtures = [
        fixture_case(fixture) for fixture in json.loads(_MEAL_FIXTURES_PATH.read_text())
    ]
    write_judge_set([*feed, *fixtures], args.out)
    sessions = len({row.session for row in rows})
    print(
        f"Read {len(rows)} feed recipes from {sessions} sessions; "
        f"kept {len(feed)}, skipped {skipped} that no longer fit Recipe.\n"
        f"Added {len(fixtures)} meal fixtures. Wrote {len(feed) + len(fixtures)} "
        f"cases to {args.out}."
    )


if __name__ == "__main__":
    main()
