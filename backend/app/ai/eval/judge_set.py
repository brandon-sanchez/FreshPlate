"""The meal judge agreement set: real recipes, their requests, and human labels."""

from __future__ import annotations

import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.ai.agents.models import Recipe
from app.ai.eval.cases import DEFAULT_KITCHEN_BASICS, PREFERENCE_KEYS

JUDGE_SET_PATH = Path(__file__).with_name("judge_set.json")
JUDGE_LABELS_PATH = Path(__file__).with_name("judge_labels.jsonl")

Criterion = Literal["is_requested_dish", "realistic_portions", "coherent_method"]
CRITERIA: tuple[Criterion, ...] = get_args(Criterion)
"""The ``MealCheck`` answers a person labels, in the order the tool asks them."""


class JudgeSetError(ValueError):
    """A set or label file is malformed, or a stored recipe can't be used."""


class KitchenItem(BaseModel):
    """One kitchen food a recipe draws on, as the judge sees it.

    Attributes:
        id: A short label, such as ``f1``, that the recipe's ingredients use
            in place of the household's food id.
        quantity: The stock on hand when the recipe was written, in ``unit``.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    quantity: float
    unit: str = Field(min_length=1)


class JudgeCase(BaseModel):
    """One recipe to judge, with the request and kitchen it was written for.

    Attributes:
        id: A stable label: ``feed-NNN`` for a stored feed recipe, or
            ``fixture-`` and the fixture's name for a hand-written one.
        source: ``feed`` for a recipe the app served, ``fixture`` for a
            borderline case from ``meal_fixtures.json``.
        preferences: The cook's answers, with blank ones dropped.
        kitchen: The foods the recipe uses, labeled to match its ingredients.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(min_length=1)
    source: Literal["feed", "fixture"]
    preferences: dict[str, str]
    kitchen: list[KitchenItem]
    recipe: Recipe

    @field_validator("preferences")
    @classmethod
    def _known_questions(cls, preferences: dict[str, str]) -> dict[str, str]:
        unknown = sorted(set(preferences) - PREFERENCE_KEYS)
        if unknown:
            raise ValueError(f"unknown preference keys: {unknown}")
        return preferences

    @property
    def recipe_hash(self) -> str:
        """Return a short fingerprint of the recipe, which a label records."""
        text = self.recipe.model_dump_json(exclude_defaults=True)
        return hashlib.sha256(text.encode()).hexdigest()[:12]

    def state(self) -> dict[str, Any]:
        """Return the recipe state ``assess_meal`` reads for this case."""
        return {
            "usable_items": [item.model_dump() for item in self.kitchen],
            "preferences": self.preferences,
            "kitchen_basics": DEFAULT_KITCHEN_BASICS,
        }


class HumanLabel(BaseModel):
    """A person's answers to the judged checklist questions for one case.

    Attributes:
        case_id: The ``JudgeCase.id`` the answers belong to.
        recipe_hash: The case's ``recipe_hash`` when it was labeled. A
            label whose hash no longer matches is stale; see
            ``current_labels``.
        note: Why the labeler answered as they did, when it was a close call.
    """

    model_config = ConfigDict(extra="forbid", frozen=True)

    case_id: str = Field(min_length=1)
    recipe_hash: str = Field(min_length=1)
    is_requested_dish: bool
    realistic_portions: bool
    coherent_method: bool
    note: str | None = None

    @property
    def passes(self) -> bool:
        """Return whether the labeler would keep the recipe on these criteria."""
        return all(getattr(self, criterion) for criterion in CRITERIA)


class FeedRow(BaseModel):
    """One stored feed recipe and its session's request, as the collector reads them.

    Attributes:
        session: The feed session's id. It groups rows for sampling and is
            never written to the set.
    """

    model_config = ConfigDict(extra="ignore", frozen=True)

    session: str
    position: int
    preferences: dict[str, Any]
    usable_items: list[dict[str, Any]]
    recipe: dict[str, Any]


def load_judge_set(path: Path = JUDGE_SET_PATH) -> list[JudgeCase]:
    """Return the set's cases in file order.

    Raises:
        JudgeSetError: The file can't be read, a case is invalid, or two
            cases share an id.
    """
    try:
        raw = json.loads(path.read_text())
        cases = [JudgeCase.model_validate(case) for case in raw]
    except (OSError, ValueError, TypeError) as exc:
        raise JudgeSetError(f"Judge set {path} is invalid: {exc}") from exc
    repeated = [key for key, count in Counter(c.id for c in cases).items() if count > 1]
    if repeated:
        raise JudgeSetError(f"Judge case ids must be unique: {repeated}")
    return cases


def write_judge_set(cases: Sequence[JudgeCase], path: Path = JUDGE_SET_PATH) -> None:
    """Write ``cases`` as indented JSON, replacing the file."""
    payload = [case.model_dump(mode="json", exclude_defaults=True) for case in cases]
    path.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n")


def load_labels(path: Path = JUDGE_LABELS_PATH) -> dict[str, HumanLabel]:
    """Return the labels in a JSON Lines file, keyed by case id.

    A case labeled twice keeps its later line, so relabeling appends.
    A missing file means nothing is labeled yet.

    Raises:
        JudgeSetError: A line isn't a valid label.
    """
    if not path.exists():
        return {}
    labels: dict[str, HumanLabel] = {}
    for number, line in enumerate(path.read_text().splitlines(), start=1):
        if not line.strip():
            continue
        try:
            label = HumanLabel.model_validate_json(line)
        except ValidationError as exc:
            raise JudgeSetError(f"{path}:{number} is not a label: {exc}") from exc
        labels[label.case_id] = label
    return labels


def current_labels(
    cases: Iterable[JudgeCase], labels: Mapping[str, HumanLabel]
) -> tuple[dict[str, HumanLabel], list[str]]:
    """Return the labels that still match their case's recipe.

    A rebuilt set can give an id to a different recipe, so a label counts
    only when its ``recipe_hash`` matches the case's.

    Returns:
        The matching labels keyed by case id, and the ids of cases whose
        label is stale. Labels for ids the set doesn't hold are dropped.
    """
    current: dict[str, HumanLabel] = {}
    stale: list[str] = []
    for case in cases:
        label = labels.get(case.id)
        if label is None:
            continue
        if label.recipe_hash == case.recipe_hash:
            current[case.id] = label
        else:
            stale.append(case.id)
    return current, stale


def append_label(label: HumanLabel, path: Path = JUDGE_LABELS_PATH) -> None:
    """Add ``label`` as one line at the end of the labels file."""
    text = path.read_text() if path.exists() else ""
    with path.open("a") as file:
        if text and not text.endswith("\n"):
            file.write("\n")
        file.write(label.model_dump_json(exclude_none=True) + "\n")


def feed_case(
    case_id: str,
    *,
    preferences: Mapping[str, Any],
    usable_items: Sequence[Mapping[str, Any]],
    recipe: Mapping[str, Any],
) -> JudgeCase:
    """Return a stored feed recipe as a case that holds no household ids.

    Each kitchen food the recipe uses gets a label from ``f1`` up, in the
    order the ingredients first use it, and the ingredients and steps point
    at those labels. Foods the recipe doesn't use are left out, and so are
    the card fields the app adds after review, such as ``recipe_id``.

    Args:
        case_id: The id the case gets.
        preferences: The feed session's ``preferences`` column.
        usable_items: The feed session's ``usable_items`` column.
        recipe: The feed item's ``recipe`` column.

    Raises:
        JudgeSetError: The recipe doesn't fit ``Recipe``, or uses a food the
            session's kitchen doesn't list.
    """
    stock = {str(item["id"]): item for item in usable_items}
    labels: dict[str, str] = {}
    try:
        parsed = Recipe.model_validate(
            {key: value for key, value in recipe.items() if key in Recipe.model_fields}
        )
    except ValidationError as exc:
        raise JudgeSetError(f"{case_id}: stored recipe is not a Recipe") from exc
    for ingredient in parsed.ingredients:
        food = ingredient.inventory_item_id
        if food is None or food in labels:
            continue
        if food not in stock:
            raise JudgeSetError(f"{case_id}: ingredient uses a food not in the kitchen")
        labels[food] = f"f{len(labels) + 1}"

    try:
        kitchen = [
            KitchenItem(
                id=label,
                name=stock[food]["name"],
                quantity=stock[food]["quantity"],
                unit=stock[food]["unit"],
            )
            for food, label in labels.items()
        ]
    except (KeyError, ValidationError) as exc:
        raise JudgeSetError(f"{case_id}: kitchen food is incomplete") from exc
    relabeled = parsed.model_copy(
        update={
            "ingredients": [
                ingredient.model_copy(
                    update={
                        "inventory_item_id": labels.get(
                            ingredient.inventory_item_id or ""
                        )
                    }
                )
                for ingredient in parsed.ingredients
            ],
            "steps": [
                step.model_copy(
                    update={"uses": [labels[u] for u in step.uses if u in labels]}
                )
                for step in parsed.steps
            ],
        }
    )
    return JudgeCase(
        id=case_id,
        source="feed",
        preferences=_stated(preferences),
        kitchen=kitchen,
        recipe=relabeled,
    )


def fixture_case(fixture: Mapping[str, Any]) -> JudgeCase:
    """Return one ``meal_fixtures.json`` entry as a case.

    The fixture names no kitchen, so each food its ingredients use is
    stocked at twice the recipe's amount, enough that stock never decides
    the label.
    """
    recipe = Recipe.model_validate(fixture["recipe"])
    kitchen: dict[str, KitchenItem] = {}
    for ingredient in recipe.ingredients:
        food = ingredient.inventory_item_id
        if food is not None and food not in kitchen:
            kitchen[food] = KitchenItem(
                id=food,
                name=ingredient.name,
                quantity=(ingredient.use_amount or 1) * 2,
                unit=ingredient.unit,
            )
    slug = re.sub(r"[^a-z0-9]+", "-", fixture["name"].lower()).strip("-")
    return JudgeCase(
        id=f"fixture-{slug}",
        source="fixture",
        preferences=_stated(fixture.get("preferences", {})),
        kitchen=list(kitchen.values()),
        recipe=recipe,
    )


def sample_feed(
    rows: Iterable[FeedRow], *, size: int, seed: int
) -> tuple[list[JudgeCase], int]:
    """Pick up to ``size`` feed recipes, spread across as many sessions as possible.

    Sessions are visited in a shuffled order, one recipe from each per round,
    so a session with 30 recipes can't crowd out the others. The same rows,
    ``size`` and ``seed`` always give the same cases. Rows ``feed_case``
    rejects are skipped and counted.

    Returns:
        The cases, numbered ``feed-001`` up in the order picked, and how many
        rows were skipped.
    """
    rng = random.Random(seed)
    by_session: dict[str, list[FeedRow]] = defaultdict(list)
    for row in sorted(rows, key=lambda r: (r.session, r.position)):
        by_session[row.session].append(row)
    queues = [by_session[key] for key in sorted(by_session)]
    rng.shuffle(queues)
    for queue in queues:
        rng.shuffle(queue)

    cases: list[JudgeCase] = []
    skipped = 0
    while len(cases) < size and any(queues):
        for queue in queues:
            if not queue or len(cases) == size:
                continue
            row = queue.pop()
            try:
                cases.append(
                    feed_case(
                        f"feed-{len(cases) + 1:03d}",
                        preferences=row.preferences,
                        usable_items=row.usable_items,
                        recipe=row.recipe,
                    )
                )
            except JudgeSetError:
                skipped += 1
    return cases, skipped


def _stated(preferences: Mapping[str, Any]) -> dict[str, str]:
    return {
        key: value.strip()
        for key, value in preferences.items()
        if key in PREFERENCE_KEYS and isinstance(value, str) and value.strip()
    }
