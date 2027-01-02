from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from app.ai.eval.pairing.foods import FoodNames, load_food_names
from app.ai.eval.pairing.heldout import (
    DECOYS,
    Question,
    ask_questions,
    auc,
    estimate,
    hit_at_one,
)
from app.ai.eval.pairing.recipes import FoodRecipe, read_recipes, split_recipes
from app.ai.eval.pairing.scores import MIN_TOGETHER, PairingMeasure
from app.inventory.usda_profiles import read_catalog
from scripts import measure_food_pairing

CATALOG = Path(__file__).parents[1] / "scripts/data/food_profile_catalog.csv"


@pytest.fixture(scope="module")
def names() -> FoodNames:
    return load_food_names(read_catalog(CATALOG))


def recipe(
    number: int,
    foods: str,
    *,
    title: str | None = None,
    named: str = "",
    cuisine: str | None = None,
    well_rated: bool = False,
) -> FoodRecipe:
    used = frozenset(foods.split())
    return FoodRecipe(
        id=number,
        title=title or f"dish{number}",
        foods=used,
        named=used | frozenset(named.split()),
        category="",
        cuisine=cuisine,
        well_rated=well_rated,
    )


@pytest.mark.parametrize(
    ("name", "food"),
    [
        ("Salmon fillets", "salmon"),
        ("Baby spinach", "spinach"),
        ("Jasmine rice", "rice"),
        ("Greek yogurt", "yogurt"),
        ("boneless skinless chicken breast halves", "chicken"),
        ("chicken bouillon cubes", "chicken broth"),
        ("lemon, juice of", "lemon"),
        ("peanut butter", "peanut butter"),
        ("butter lettuce", "lettuce"),
        ("halibut steaks", "halibut"),
        ("dried chilies", "hot chili pepper"),
        ("habanero peppers", "hot chili pepper"),
        ("light cream cheese", "cream cheese"),
        ("white chocolate chips", "chocolate chips"),
        ("tuna packed in water", "tuna"),
        ("olive oil", "olive oil"),
        ("fresh dill", "dill"),
        ("parchment paper", None),
    ],
)
def test_ingredient_name_maps_to_its_food(names, name, food):
    assert names.food(name) == food


def test_every_catalog_profile_maps_to_a_food(names):
    catalog = read_catalog(CATALOG)
    assert [e.profile_key for e in catalog if names.food(e.profile_key) is None] == []


def test_one_name_for_two_foods_is_rejected():
    with pytest.raises(ValueError, match="names two foods"):
        FoodNames({"herb": {"cilantro": ["coriander"], "coriander": []}})


def test_text_adds_foods_the_ingredient_list_dropped(names):
    added = names.used("Stir in the white beans and sesame oil.", ["spinach"])
    assert added == {"navy beans", "sesame oil"}


def test_text_does_not_add_verbs_or_short_names_of_listed_foods(names):
    text = "Cream the butter, roll the dough and top with the cheese."
    assert names.used(text, ["butter", "sharp cheddar cheese"]) == frozenset()


def test_text_does_not_add_tools_or_garlic_cloves(names):
    text = "Mince the cloves of garlic. Cover with a tea towel."
    added = names.used(text, ["garlic"])
    assert [food for food in added if names.counts(food)] == []


def write_source(path: Path, rows: list[dict]) -> Path:
    defaults = {
        "RecipeCategory": "Dessert",
        "Keywords": [],
        "RecipeInstructions": [],
        "AggregatedRating": None,
        "ReviewCount": None,
    }
    pq.write_table(pa.Table.from_pylist([defaults | row for row in rows]), path)
    return path


def test_read_recipes_joins_list_title_and_steps(tmp_path, names):
    source = write_source(
        tmp_path / "recipes.parquet",
        [
            {
                "RecipeId": 7.0,
                "Name": "White Bean and Spinach Soup",
                "RecipeIngredientParts": ["fresh spinach", "salt", None],
                "RecipeInstructions": ["Add garlic.", "Cream it in a blender."],
                "Keywords": ["Mexican", "Easy"],
                "AggregatedRating": 5.0,
                "ReviewCount": 3,
            },
            {"RecipeId": 8.0, "Name": "Ice", "RecipeIngredientParts": ["water"]},
        ],
    )
    [soup] = read_recipes(source, names)
    assert soup.foods == {"navy beans", "spinach", "garlic"}
    assert "cream" in soup.named
    assert soup.cuisine == "Mexican and Tex-Mex"
    assert soup.well_rated


def test_read_recipes_does_not_count_the_dish_as_an_ingredient(tmp_path, names):
    source = write_source(
        tmp_path / "recipes.parquet",
        [
            {
                "RecipeId": 1.0,
                "Name": "Banana Bread",
                "RecipeIngredientParts": ["bananas", "eggs"],
                "RecipeInstructions": ["Slice the bread."],
            },
            {
                "RecipeId": 2.0,
                "Name": "Rosemary Loaf",
                "RecipeIngredientParts": ["flour", "rosemary"],
                "RecipeInstructions": ["Cool the bread."],
            },
            {
                "RecipeId": 3.0,
                "Name": "French Toast",
                "RecipeIngredientParts": ["eggs", "milk"],
                "RecipeInstructions": ["Dip the bread."],
            },
        ],
    )
    bananas, loaf, toast = read_recipes(source, names)
    assert bananas.foods == {"banana", "egg"}
    assert loaf.foods == {"all-purpose flour", "rosemary"}
    assert toast.foods == {"egg", "milk", "bread"}
    assert "bread" in bananas.named


def test_split_drops_a_title_that_differs_only_in_spacing():
    held = [
        recipe(n, "a b", title=f"Apple Butter{n}", well_rated=True) for n in range(50)
    ]
    copies = [recipe(100 + n, "a b", title=f"Applebutter{n}") for n in range(50)]
    split = split_recipes([*held, *copies])
    tested = {r.title.removeprefix("Apple Butter") for r in split.holdout}
    assert tested
    assert tested.isdisjoint(r.title.removeprefix("Applebutter") for r in split.counted)


def test_split_keeps_near_duplicate_titles_out_of_the_counts():
    held = [
        recipe(n, "a b", title=f"baked salmon dill sauce {n}x", well_rated=True)
        for n in range(200)
    ]
    copies = [
        recipe(1000 + n, "a b", title=f"The Baked Salmon with Dill Sauce {n}x")
        for n in range(200)
    ]
    other = recipe(5000, "a b", title="plum cake")
    split = split_recipes([*held, *copies, other])

    assert split.holdout and split.tuning
    tested = {r.title.split()[-1] for r in (*split.holdout, *split.tuning)}
    counted = {r.title.split()[-1] for r in split.counted}
    assert tested.isdisjoint(counted)
    assert other in split.counted


def test_split_does_not_depend_on_recipe_order():
    recipes = [
        recipe(n, "a b", title=f"dish number{n}", well_rated=True) for n in range(100)
    ]
    forward, backward = split_recipes(recipes), split_recipes(recipes[::-1])
    assert set(forward.holdout) == set(backward.holdout)
    assert set(forward.tuning) == set(backward.tuning)


def test_score_compares_shared_recipes_with_chance():
    together = [recipe(n, "salmon dill") for n in range(100)]
    apart = [recipe(100 + n, "beef onion") for n in range(100)]
    score = PairingMeasure([*together, *apart], prior=0).score("dill", "salmon")
    assert score.score == pytest.approx(1.0)
    assert (score.together, score.expected) == (100, 50)
    assert (score.first_count, score.second_count) == (100, 100)


def test_rare_pair_scores_closer_to_chance_than_a_common_one():
    rare = [recipe(n, "fig brie") for n in range(MIN_TOGETHER)]
    common = [recipe(100 + n, "salmon dill") for n in range(200)]
    rest = [recipe(1000 + n, "beef onion") for n in range(800)]
    measure = PairingMeasure([*rare, *common, *rest])
    assert (
        0 < measure.score("fig", "brie").score < measure.score("salmon", "dill").score
    )


@pytest.mark.parametrize("together", [0, MIN_TOGETHER - 1])
def test_pair_with_too_few_shared_recipes_has_no_score(together):
    shared = [recipe(n, "salmon chocolate") for n in range(together)]
    apart = [
        recipe(100 + n, food) for food in ("salmon", "chocolate") for n in range(99)
    ]
    measure = PairingMeasure([*shared, *apart])
    assert measure.score("salmon", "chocolate").score is None
    assert measure.best_partners("salmon", ["chocolate"]) == []


def test_cuisine_score_starts_from_the_overall_score():
    greek = [recipe(n, "lamb mint", cuisine="Greek") for n in range(MIN_TOGETHER)]
    rest = [recipe(100 + n, "lamb mint") for n in range(200)]
    other = [recipe(1000 + n, "beef onion") for n in range(800)]
    measure = PairingMeasure([*greek, *rest, *other])
    overall = measure.score("lamb", "mint").score
    within = measure.score("lamb", "mint", "Greek")
    assert within.together == MIN_TOGETHER
    assert overall / 2 < within.score < overall


def test_decoys_are_absent_from_the_recipe_and_balanced_in_rarity():
    foods = [f"food{n}" for n in range(12)]
    names = FoodNames({"group": {food: [] for food in foods}, "main": {"salmon": []}})
    counts = PairingMeasure(
        recipe(n * 1000 + i, food)
        for n, food in enumerate(foods)
        for i in range(100 + n)
    ).overall
    asked = [
        recipe(n, "salmon food6", named="food5", well_rated=True) for n in range(40)
    ]
    questions = [q for q in ask_questions(asked, counts, names) if q.partner == "food6"]

    assert questions
    for question in questions:
        assert len(question.decoys) == DECOYS
        assert not {"food5", "food6", "salmon"} & set(question.decoys)
        commoner = sum(counts.foods[f] > counts.foods["food6"] for f in question.decoys)
        assert commoner in (4, 5)


def question(number: int = 0) -> Question:
    decoys = tuple(f"decoy{n}" for n in range(DECOYS))
    return Question(recipe(number, "salmon dill"), "salmon", "dill", decoys)


@pytest.mark.parametrize(
    ("scores", "area", "hit"),
    [
        ({"dill": 1}, 1.0, 1.0),
        ({}, 0.5, 0.1),
        ({"decoy0": 1}, 4 / 9, 0.0),
        ({"dill": 1, "decoy0": 1}, 8.5 / 9, 0.5),
    ],
)
def test_ties_count_as_a_guess(scores, area, hit):
    def scorer(_question, food):
        return scores.get(food, 0)

    assert auc(question(), scorer) == pytest.approx(area)
    assert hit_at_one(question(), scorer) == pytest.approx(hit)


def test_estimate_interval_holds_the_mean_and_widens_for_repeated_dishes():
    values = [n % 2 for n in range(400)]
    varied = estimate([question(n) for n in range(400)], values)
    assert varied.low < varied.mean == 0.5 < varied.high
    assert varied.questions == 400

    dishes = [recipe(n, "a b", title=f"dish{n // 2 % 10}") for n in range(400)]
    repeated = estimate(
        [Question(dish, "a", "b", ()) for dish in dishes],
        [n // 2 % 2 for n in range(400)],
    )
    assert repeated.high - repeated.low > varied.high - varied.low


def test_estimate_needs_questions():
    with pytest.raises(ValueError, match="no questions"):
        estimate([], [])


@pytest.fixture
def small_source(tmp_path) -> str:
    rows = [
        {
            "RecipeId": float(n),
            "Name": f"Dish {n}",
            "RecipeIngredientParts": ["salmon", "dill"],
            "Keywords": ["Greek"] if n == 0 else [],
        }
        for n in range(9)
    ]
    return str(write_source(tmp_path / "recipes.parquet", rows))


def test_command_prints_a_pair_overall_and_by_cuisine(small_source, capsys):
    run = ["--source", small_source, "--pair", "salmon", "fresh dill"]
    assert measure_food_pairing.main(run) == 0
    printed = capsys.readouterr().out
    assert "salmon + dill: +0.00 (9 recipes together" in printed
    assert "Greek: not enough data (1 recipes together" in printed
    assert "South Asian: not enough data (0 recipes together" in printed


@pytest.mark.parametrize(
    ("first", "second", "message"),
    [
        ("salmon", "gravel", "doesn't count gravel"),
        ("olive oil", "salmon", "doesn't count olive oil"),
        ("salmon", "salmon fillets", "both names mean salmon"),
    ],
)
def test_command_rejects_a_pair_it_cannot_score(
    small_source, capsys, first, second, message
):
    with pytest.raises(SystemExit) as stopped:
        measure_food_pairing.main(["--source", small_source, "--pair", first, second])
    assert stopped.value.code == 2
    assert message in capsys.readouterr().err


def test_command_says_when_the_source_is_missing_or_untestable(small_source, capsys):
    with pytest.raises(SystemExit) as stopped:
        measure_food_pairing.main(["--source", f"{small_source}.gone"])
    assert stopped.value.code == 2
    assert measure_food_pairing.main(["--source", small_source]) == 1
    assert "No recipe has enough" in capsys.readouterr().out
