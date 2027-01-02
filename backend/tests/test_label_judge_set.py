import pytest

from app.ai.eval.judge_set import (
    HumanLabel,
    append_label,
    fixture_case,
    load_labels,
    write_judge_set,
)
from scripts import label_judge_set
from scripts.label_judge_set import QuitLabeling, ask_label, render_case

SNACK = fixture_case(
    {
        "name": "snack",
        "preferences": {"meal": "Snack"},
        "recipe": {
            "title": "Celery with peanut butter",
            "headnote": "Crunchy and quick.",
            "cook_time_minutes": 5,
            "servings": 2,
            "ingredients": [
                {
                    "name": "Celery",
                    "inventory_item_id": "celery",
                    "use_amount": 4,
                    "unit": "stalks",
                    "prep": "trimmed",
                },
                {"name": "Salt", "inventory_item_id": None, "unit": "pinch"},
            ],
            "steps": ["Fill the celery\nSpread peanut butter in each stalk."],
        },
    }
)


def replies(*answers):
    queue = list(answers)
    return lambda prompt: queue.pop(0)


def test_render_case_shows_the_request_per_serving_amounts_and_steps():
    text = render_case(SNACK)

    assert "Asked for a snack (meal: Snack)" in text
    assert "serves 2" in text
    assert "Crunchy and quick." in text
    assert "4 stalks Celery, trimmed [2 stalks]  from Celery, 8 stalks on hand" in text
    assert "pinch Salt  kitchen basic" in text
    assert "1. Fill the celery: Spread peanut butter in each stalk." in text


def test_ask_label_asks_about_the_requested_kind_and_records_answers():
    asked = []

    def read(prompt):
        asked.append(prompt)
        return {0: "Y", 1: "n", 2: "y", 3: "Too little for two"}[len(asked) - 1]

    label = ask_label(SNACK, read=read, write=lambda text: None)

    assert "as the snack?" in asked[0]
    assert (label.is_requested_dish, label.realistic_portions) == (True, False)
    assert label.coherent_method is True
    assert label.note == "Too little for two"


def test_ask_label_repeats_a_question_until_the_answer_is_understood():
    shown = []

    label = ask_label(
        SNACK, read=replies("maybe", "y", "y", "y", ""), write=shown.append
    )

    assert label.is_requested_dish is True
    assert label.note is None
    assert "Type y, n" in shown[-1]


def test_ask_label_skips_or_quits_on_request():
    assert ask_label(SNACK, read=replies("y", "s"), write=lambda text: None) is None
    with pytest.raises(QuitLabeling):
        ask_label(SNACK, read=replies("q"), write=lambda text: None)


def test_main_labels_unlabeled_cases_and_stops_on_quit(tmp_path, monkeypatch):
    cases = tmp_path / "set.json"
    labels = tmp_path / "labels.jsonl"
    second = SNACK.model_copy(update={"id": "fixture-two"})
    write_judge_set([SNACK, second], cases)
    monkeypatch.setattr("builtins.input", replies("y", "y", "n", "", "q"))

    label_judge_set.main(["--cases", str(cases), "--labels", str(labels)])

    saved = load_labels(labels)
    assert list(saved) == [SNACK.id]
    assert saved[SNACK.id].coherent_method is False
    assert saved[SNACK.id].recipe_hash == SNACK.recipe_hash


def test_main_relabels_a_case_whose_recipe_changed(tmp_path, monkeypatch, capsys):
    cases = tmp_path / "set.json"
    labels = tmp_path / "labels.jsonl"
    write_judge_set([SNACK], cases)
    append_label(
        HumanLabel(
            case_id=SNACK.id,
            recipe_hash="old",
            is_requested_dish=True,
            realistic_portions=True,
            coherent_method=True,
        ),
        labels,
    )
    monkeypatch.setattr("builtins.input", replies("n", "y", "y", ""))

    label_judge_set.main(["--cases", str(cases), "--labels", str(labels)])

    assert "Relabeling 1 cases" in capsys.readouterr().out
    assert load_labels(labels)[SNACK.id].is_requested_dish is False
