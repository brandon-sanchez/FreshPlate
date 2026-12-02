from datetime import date

from pydantic_core import to_jsonable_python

from app.ai.agents.models import Recipe
from app.ai.agents.nodes import analyze_inventory
from app.ai.eval.runner import CaseResult, PipelineOutput, RecipeScore
from app.ai.eval.scorecard import Scorecard
from app.ai.eval.scorers import repeated_pairings
from tests.recipe_fakes import NO_BASICS


def score(alignment, *, violations=(), unmet=(), coverage=100, judge_error=None):
    return RecipeScore(
        title="Dish",
        coverage=coverage,
        completeness=100,
        mapping_validity=100,
        preference_alignment=alignment,
        unmet_preferences=list(unmet),
        quantity_violations=list(violations),
        judge_error=judge_error,
    )


def case(name, scores, *, seconds=10.0, error=None):
    output = PipelineOutput(
        recipes=[], kitchen=[], kitchen_basics=[], seconds=seconds, error=error
    )
    return CaseResult(name=name, output=output, scores=scores)


RESULTS = [
    case("pasta", [score(100), score(50, unmet=["diet"], violations=["2 kg salt"])]),
    case(
        "curry", [score(80, coverage=50), score(None, judge_error="down")], seconds=20.0
    ),
    case("soup", [], seconds=31.0, error="TimeoutError: deadline"),
]


def test_recipe_metrics_average_every_returned_recipe():
    scorecard = Scorecard.from_results(RESULTS, mode="live")

    assert scorecard.cases == 3
    assert scorecard.cases_with_recipes == 2
    assert scorecard.cases_failed == 1
    assert scorecard.recipes == 4
    assert scorecard.coverage == 87.5
    assert scorecard.preference_alignment == 76.7
    assert scorecard.quantity_violation_rate == 0.333
    assert scorecard.judge_failures == 1
    assert scorecard.median_seconds == 20.0
    assert scorecard.max_seconds == 31.0


def test_each_case_row_names_what_went_wrong():
    rows = {
        row.name: row for row in Scorecard.from_results(RESULTS, mode="live").case_rows
    }

    assert rows["pasta"].preference_alignment == 75
    assert rows["pasta"].unmet_preferences == ["diet"]
    assert rows["pasta"].quantity_violations == ["2 kg salt"]
    assert rows["curry"].judge_failures == 1
    assert rows["soup"].recipes == 0
    assert rows["soup"].error == "TimeoutError: deadline"


def test_rendered_scorecard_shows_headline_metrics_and_failures():
    text = Scorecard.from_results(
        RESULTS, mode="live", experiment="freshplate-live", url="https://example.test/x"
    ).render()

    assert "Cases with recipes      2/3" in text
    assert "Preference alignment    76.7" in text
    assert "missed diet" in text
    assert "TimeoutError: deadline" in text
    assert "https://example.test/x" in text
    assert all(line == line.rstrip() for line in text.splitlines())


def _pair_kitchen():
    lines = [
        {
            "id": "chicken",
            "name": "Chicken",
            "available": 500,
            "stock_base": "g",
            "category": "Meat & Seafood",
        },
        {
            "id": "spinach",
            "name": "Spinach",
            "available": 200,
            "stock_base": "g",
            "next_expiry": "2026-11-18",
        },
        {"id": "rice", "name": "Rice", "available": 900, "stock_base": "g"},
    ]
    usable = analyze_inventory(
        {"kitchen_basics": NO_BASICS, "inventory": lines}, today=date(2026, 11, 17)
    )["usable_items"]
    return to_jsonable_python(usable)


def _uses(*food_ids):
    return Recipe.model_validate(
        {
            "title": "Dish",
            "cook_time_minutes": 20,
            "servings": 2,
            "ingredients": [
                {"name": food, "inventory_item_id": food, "use_amount": 1, "unit": "g"}
                for food in food_ids
            ],
            "steps": ["Cook."],
        }
    )


def test_recipes_that_feature_the_same_meat_and_expiring_food_are_repeats():
    recipes = [
        _uses("chicken", "spinach", "rice"),
        _uses("chicken", "spinach"),
        _uses("chicken"),
        _uses("rice"),
        _uses("rice"),
    ]

    assert repeated_pairings(recipes, _pair_kitchen()) == 1


def test_the_scorecard_counts_and_notes_repeated_pairings():
    output = PipelineOutput(
        recipes=[_uses("chicken", "spinach"), _uses("spinach", "chicken", "rice")],
        kitchen=_pair_kitchen(),
        kitchen_basics=[],
        seconds=5.0,
    )
    result = CaseResult(name="use it up", output=output, scores=[score(100)] * 2)

    scorecard = Scorecard.from_results([result], mode="offline")

    assert scorecard.repeated_pairings == 1
    assert "Repeated pairings       1" in scorecard.render()
    assert "repeated pairings: 1" in scorecard.render()


def test_a_named_dish_case_counts_no_repeated_pairings():
    output = PipelineOutput(
        recipes=[_uses("chicken", "spinach"), _uses("chicken", "spinach")],
        kitchen=_pair_kitchen(),
        kitchen_basics=[],
        seconds=5.0,
    )
    result = CaseResult(
        name="chicken curry", output=output, scores=[score(100)] * 2, named_dish=True
    )

    scorecard = Scorecard.from_results([result], mode="offline")

    assert scorecard.case_rows[0].repeated_pairings is None
    assert scorecard.repeated_pairings == 0
