import json
import re

import pytest
from pydantic import ValidationError

from app.ai.eval.judge_set import (
    JUDGE_SET_PATH,
    FeedRow,
    HumanLabel,
    JudgeCase,
    JudgeSetError,
    append_label,
    current_labels,
    feed_case,
    fixture_case,
    load_judge_set,
    load_labels,
    sample_feed,
    write_judge_set,
)
from scripts import collect_judge_set

CHICKEN_ID = "3f2a9c1e-0000-4000-8000-000000000001"
RICE_ID = "3f2a9c1e-0000-4000-8000-000000000002"
UNUSED_ID = "3f2a9c1e-0000-4000-8000-000000000003"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-")


def stored_recipe(**overrides):
    recipe = {
        "recipe_id": "9b1d0000-0000-4000-8000-00000000abcd",
        "match_percent": 100,
        "saves_expiring": True,
        "title": "Chicken rice bowl",
        "cook_time_minutes": 30,
        "servings": 2,
        "ingredients": [
            {
                "name": "Rice",
                "inventory_item_id": RICE_ID,
                "use_amount": 150,
                "unit": "g",
            },
            {
                "name": "Chicken thighs",
                "inventory_item_id": CHICKEN_ID,
                "use_amount": 300,
                "unit": "g",
            },
            {"name": "Salt", "inventory_item_id": None, "unit": "pinch"},
        ],
        "steps": [
            {"instruction": "Cook the rice", "uses": [RICE_ID]},
            {"instruction": "Sear the chicken", "uses": [CHICKEN_ID]},
        ],
    }
    return {**recipe, **overrides}


USABLE_ITEMS = [
    {
        "id": CHICKEN_ID,
        "name": "Chicken thighs",
        "quantity": 600,
        "unit": "g",
        "food": "chicken",
        "lot_count": 2,
    },
    {"id": RICE_ID, "name": "Rice", "quantity": 1000, "unit": "g"},
    {"id": UNUSED_ID, "name": "Apples", "quantity": 4, "unit": "each"},
]


def row(session, position, **recipe_overrides):
    return FeedRow(
        session=session,
        position=position,
        preferences={"meal": "Dinner", "occasion": "  ", "time": None},
        usable_items=USABLE_ITEMS,
        recipe=stored_recipe(**recipe_overrides),
    )


def test_feed_case_relabels_foods_and_drops_ids_the_set_must_not_hold():
    case = feed_case(
        "feed-001",
        preferences={"meal": "Dinner", "occasion": " ", "user_id": "x"},
        usable_items=USABLE_ITEMS,
        recipe=stored_recipe(),
    )

    assert case.preferences == {"meal": "Dinner"}
    assert [(item.id, item.name) for item in case.kitchen] == [
        ("f1", "Rice"),
        ("f2", "Chicken thighs"),
    ]
    assert [i.inventory_item_id for i in case.recipe.ingredients] == ["f1", "f2", None]
    assert [step.uses for step in case.recipe.steps] == [["f1"], ["f2"]]
    assert not UUID.search(case.model_dump_json())


def test_feed_case_rejects_a_recipe_that_uses_a_food_the_kitchen_lacks():
    recipe = stored_recipe()
    recipe["ingredients"][0]["inventory_item_id"] = "gone"

    with pytest.raises(JudgeSetError, match="not in the kitchen"):
        feed_case("feed-001", preferences={}, usable_items=USABLE_ITEMS, recipe=recipe)


def test_feed_case_rejects_a_recipe_that_no_longer_fits_the_schema():
    with pytest.raises(JudgeSetError, match="not a Recipe"):
        feed_case(
            "feed-001",
            preferences={},
            usable_items=USABLE_ITEMS,
            recipe=stored_recipe(servings=0),
        )


def test_sample_feed_is_repeatable_whatever_the_row_order():
    rows = [row("big", n) for n in range(10)] + [row("a", 0), row("b", 0)]

    first, skipped = sample_feed(rows, size=4, seed=1)
    again, _ = sample_feed(list(reversed(rows)), size=4, seed=1)

    assert skipped == 0
    assert [case.id for case in first] == [
        "feed-001",
        "feed-002",
        "feed-003",
        "feed-004",
    ]
    assert first == again


def test_sample_feed_takes_one_per_session_before_a_second_from_any():
    rows = [row("big", n, title=f"Big {n}") for n in range(10)] + [
        row("a", 0, title="A"),
        row("b", 0, title="B"),
    ]

    cases, _ = sample_feed(rows, size=3, seed=5)

    titles = {case.recipe.title for case in cases}
    assert {"A", "B"} <= titles


def test_sample_feed_skips_and_counts_rows_that_cannot_be_used():
    rows = [row("a", 0, servings=0), row("b", 0)]

    cases, skipped = sample_feed(rows, size=5, seed=0)

    assert [case.id for case in cases] == ["feed-001"]
    assert skipped == 1


def test_fixture_case_stocks_each_food_at_twice_the_recipe_amount():
    fixture = {
        "name": "Real snack when asked",
        "preferences": {"meal": "Snack"},
        "recipe": {
            "title": "Celery with peanut butter",
            "cook_time_minutes": 5,
            "servings": 1,
            "ingredients": [
                {
                    "name": "Celery",
                    "inventory_item_id": "celery",
                    "use_amount": 2,
                    "unit": "stalks",
                }
            ],
            "steps": ["Fill the celery."],
        },
    }

    case = fixture_case(fixture)

    assert case.id == "fixture-real-snack-when-asked"
    assert case.source == "fixture"
    assert case.preferences == {"meal": "Snack"}
    assert [(i.id, i.quantity, i.unit) for i in case.kitchen] == [
        ("celery", 4, "stalks")
    ]


def test_written_set_loads_back_unchanged(tmp_path):
    path = tmp_path / "set.json"
    cases, _ = sample_feed([row("a", 0), row("b", 0)], size=2, seed=0)

    write_judge_set(cases, path)

    assert load_judge_set(path) == cases


def test_load_judge_set_rejects_repeated_ids(tmp_path):
    path = tmp_path / "set.json"
    cases, _ = sample_feed([row("a", 0)], size=1, seed=0)
    write_judge_set([cases[0], cases[0]], path)

    with pytest.raises(JudgeSetError, match="unique"):
        load_judge_set(path)


def test_committed_set_loads_and_holds_no_uuids():
    cases = load_judge_set()

    assert len(cases) >= 50
    assert not UUID.search(JUDGE_SET_PATH.read_text())


def label(case_id, recipe_hash="abc", **answers):
    return HumanLabel(
        case_id=case_id,
        recipe_hash=recipe_hash,
        **{
            "is_requested_dish": True,
            "realistic_portions": True,
            "coherent_method": True,
            **answers,
        },
    )


def test_labels_append_and_a_later_label_replaces_an_earlier_one(tmp_path):
    path = tmp_path / "labels.jsonl"
    append_label(label("feed-001"), path)
    append_label(label("feed-002", coherent_method=False, note="Raw rice"), path)
    append_label(label("feed-001", realistic_portions=False), path)

    labels = load_labels(path)

    assert set(labels) == {"feed-001", "feed-002"}
    assert labels["feed-001"].realistic_portions is False
    assert labels["feed-002"].note == "Raw rice"
    assert not labels["feed-002"].passes
    assert json.loads(path.read_text().splitlines()[0]) == {
        "case_id": "feed-001",
        "recipe_hash": "abc",
        "is_requested_dish": True,
        "realistic_portions": True,
        "coherent_method": True,
    }


def test_a_label_appended_to_a_hand_edited_file_starts_its_own_line(tmp_path):
    path = tmp_path / "labels.jsonl"
    path.write_text(label("feed-001").model_dump_json())

    append_label(label("feed-002"), path)

    assert set(load_labels(path)) == {"feed-001", "feed-002"}


def test_a_label_for_a_changed_recipe_is_stale():
    case = load_judge_set()[0]
    labels = {
        case.id: label(case.id, recipe_hash=case.recipe_hash),
        "feed-002": label("feed-002"),
        "gone": label("gone"),
    }
    cases = [case, load_judge_set()[1].model_copy(update={"id": "feed-002"})]

    current, stale = current_labels(cases, labels)

    assert list(current) == [case.id]
    assert stale == ["feed-002"]


def test_preferences_with_an_unknown_question_are_rejected():
    data = {**load_judge_set()[0].model_dump(), "preferences": {"budget": "low"}}

    with pytest.raises(ValidationError, match="unknown preference keys"):
        JudgeCase.model_validate(data)


def test_collector_refuses_to_overwrite_a_labeled_set(tmp_path):
    out = tmp_path / "set.json"
    labels = tmp_path / "labels.jsonl"
    out.write_text("[]")
    labels.write_text("")

    with pytest.raises(SystemExit, match="--force"):
        collect_judge_set.main(["--out", str(out), "--labels", str(labels)])


def test_missing_labels_file_means_nothing_is_labeled(tmp_path):
    assert load_labels(tmp_path / "none.jsonl") == {}


def test_a_malformed_label_line_names_its_line(tmp_path):
    path = tmp_path / "labels.jsonl"
    path.write_text('{"case_id": "feed-001"}\n')

    with pytest.raises(JudgeSetError, match="labels.jsonl:1"):
        load_labels(path)
