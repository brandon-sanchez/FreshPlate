"""Each diet allows and leaves out the foods a cook would expect."""

from __future__ import annotations

from typing import Any

import pytest

from app.ai.agents.diet import Diet, requested_diet


def _diet(answer: str) -> Diet:
    diet = requested_diet({"diet": answer})
    assert diet is not None
    return diet


ALLOWED = {
    "Vegetarian": """
        Eggs, Milk, Parmesan, Goat cheese, Honey, Tofu, Eggplant, Kidney beans, Oyster
        mushrooms, Vegetable broth, Broth (vegetable), Veggie burgers, Beyond sausage,
        Hamburger buns, Steak seasoning, Chicken-of-the-woods mushrooms, Vegan
        Worcestershire sauce, Greek yogurt, Butter, Crab apples, Mushroom stock, Wonton
        wrappers, Celery ribs, Beefsteak tomatoes, Pesto, Black bean burgers,
        Cauliflower steaks, Vegetarian refried beans, Buffalo mozzarella, Chili powder,
        Soy chorizo, Meatless meatballs, Graham crackers, Quorn mince, Red wine vinegar,
        Coleslaw mix, Meatless crumbles, Fishless filets, Chick'n nuggets, Chickenless
        nuggets, Beefless ground, Spinach nuggets, Frank's RedHot, Pad thai noodles,
        Sushi rice, Goldfish crackers, Vegetable sushi, Vegetable noodle soup
    """,
    "Vegan": """
        Eggplant, Coconut milk, Oat milk, Milk (oat), Unsweetened almond milk, Peanut
        butter, Almond butter, Butternut squash, Butter beans, Butter lettuce, Cocoa
        butter, Vegan cheese, Vegan butter, Dairy-free yogurt, Coconut yogurt, Cashew
        cheese, Coconut cream, Cream of tartar, Swiss chard, Tofu, Honeydew melon,
        Honeycrisp apples, Dark chocolate, Spaghetti, Sourdough bread, Soy sauce, Black
        beans, Vegan mayo, Egg-free mayonnaise, Vegetable stock, Non-dairy creamer,
        Kidney beans, Maple syrup, Red wine, Pizza dough, Pumpkin pie spice, Jackfruit,
        Vegan chocolate chip cookies, Coconut milk ice cream, Impossible burgers, Romano
        beans, Nutritional yeast, Flour tortillas, Oatly barista, Soymilk, Coleslaw mix,
        Bread & butter pickles, Coconut whipped topping, Coconut plain yogurt, Honey
        tangerines, Vegan mac and cheese
    """,
    "Gluten-free": """
        Rice, Rice noodles, Corn tortillas, Tortillas (corn), Flour (almond), Almond
        flour, Buckwheat, Gluten-free bread, Gluten-free oats, Tamari, Quinoa, Chickpea
        pasta, Red lentil penne, Potatoes, Polenta, Cornstarch, Rice cakes, Spaghetti
        squash, Pasta sauce, Bread-and-butter pickles, Ginger beer, Root beer, Taco
        shells, Tortilla chips, Gluten-free soy sauce, Glass noodles, Popcorn, Coconut
        aminos, Cauliflower rice, Eggs, Salmon, Cheddar cheese, Corned beef, Rice
        vinegar, Brown rice pasta, Nutritional yeast, Baking powder, Rice paper,
        Buckwheat flour, Gluten-free beer, Millet, Wine, Everything bagel seasoning,
        100% buckwheat soba, 100% buckwheat soba noodles, Cream of Rice hot cereal, Rice
        vermicelli noodles, Rice stick noodles, Rice ramen, Almond flour crackers, Tart
        cherries, Cracker Barrel cheddar, Corn Chex cereal, Summer rolls, Raw chicken
        breast, Stir-fried chicken, Cheese crisps, Cornflour, Frozen corn, Chicken
        tenderloins, Gluten-free mac and cheese, Sandwich pepperoni
    """,
    "Keto": """
        Chicken thighs, Salmon, Eggs, Cheddar cheese, Heavy cream, Olive oil, Butter,
        Almonds, Strawberries, Blueberries, Avocados, Broccoli, Cauliflower rice,
        Zucchini, Spinach, Mushrooms, Green beans, Cherry tomatoes, Lemons, Almond
        flour, Coconut flour, Unsweetened almond milk, Coconut milk, Shirataki noodles,
        Tofu, Apple cider vinegar, Rice vinegar, Snow peas, Sugar snap peas, Bell
        peppers, Orange bell peppers, Bacon, Peanut butter, Sugar-free syrup, Keto
        bread, Baking soda, Club soda, Spaghetti squash, Soy sauce, Monk fruit
        sweetener, Lemon juice, Greek yogurt, Onions, Cocoa powder, Stir-fry vegetables,
        Kale chips, Cheese wraps, Parmesan crisps, Bar-S hot dogs, Cauliflower mac and
        cheese, Plain Greek yogurt, Cream cheese
    """,
}
NOT_ALLOWED = {
    "Vegetarian": """
        Chicken thighs, Ground beef, Salmon fillets, Bacon, Tuna, Shrimp, Anchovies,
        Fish sauce, Oyster sauce, Worcestershire sauce, Gelatin, Marshmallows, Lard,
        Chicken stock, Chicken-vegetable soup, Beef broth, Stock, Broth, Bouillon cubes,
        Gravy, Hot dogs, Pepperoni pizza, Prosciutto, Jell-O, Bonito flakes, Caesar
        dressing, Chicken & vegetable stock, Imitation crab, Turkey burgers, Pâté,
        Jamón, Vegetable beef soup, Pork dumplings, Refried beans, Bone broth,
        Liverwurst, Cockles, Nam pla, Rice Krispies Treats, Lucky Charms, Hake, Arctic
        char, Spareribs, Wieners, Beans and franks, Knockwurst, Italian wedding soup,
        Chili with beans, Chicharrones, Beef kebabs, Chicken katsu, Pork schnitzel,
        Scampi, Paella, Sushi, Pad thai, Chicken noodle soup, Cornish pasty
    """,
    "Vegan": """
        Milk, Eggs, Egg noodles, Honey, Mayonnaise, Butter, Greek yogurt, Cheddar
        cheese, Parmesan, Ghee, Heavy cream, Vanilla ice cream, Whey protein powder,
        Chicken thighs, Fish sauce, Gelatin, Goat cheese, Goat's milk, Brioche buns,
        Milk chocolate, Crème fraîche, Gruyère, Half & half, Ranch dressing, Naan,
        Pesto, Honey mustard, Sour cream, Croissants, Cottage cheese, Stock, Pancake
        mix, Hazelnut spread, Cheese ravioli, Coffee creamer, Buttermilk, Swiss cheese,
        Peanut butter cookies, Lactose-free milk, Worcestershire sauce, Peanut butter
        cups, Hot cocoa mix, White baking chocolate, Tiramisu, Flan, Panna cotta,
        Chocolate mousse, Cappuccino, Cannoli, Cheesesteak, Au gratin potatoes,
        Buttercream frosting, Buttered popcorn, Grana Padano, Coconut macaroons,
        Cheez-It crackers, Just egg whites, Lo mein noodles, Dark chocolate truffles,
        Baklava
    """,
    "Gluten-free": """
        Bread, Spaghetti, Penne, All-purpose flour, Flour tortillas, Soy sauce, Barley,
        Pearl barley, Couscous, Seitan, Beer, Rolled oats, Oatmeal, Ramen noodles,
        Panko, Egg noodles, Whole wheat bread, Bagels, Crackers, Pretzels, Cookies,
        Naan, Bulgur, Farro, Rye bread, Malt vinegar, Teriyaki sauce, Pizza, Cornbread,
        Croutons, Udon, Hamburger buns, Dinner rolls, Granola, Imitation crab, Chicken
        nuggets, Orzo, Potato gnocchi, Semolina, Pie crust, Cream of mushroom soup,
        Wheat germ, Rice & pasta blend, Rice and pasta blend, Black bean sauce,
        Butterbread, Rice-A-Roni, SpaghettiOs, Budweiser, Guinness, Twizzlers, Kit Kat,
        Mac and cheese, Mac & cheese, Mac n cheese, Onion rings, Chicken tenders,
        Mozzarella sticks, Popcorn chicken, Fried chicken, Crispy onions, Fish and
        chips, Vanilla wafers, Biscotti, Ladyfingers, Ice cream cones, Cream puffs,
        Baklava, Churros, Crumpets, Pumpernickel, Apple strudel, Lemon tart, Multi-seed
        crackers, Grape-Nuts, Scotch eggs, Chicken schnitzel, Shells and cheese, Peanut
        noodles, Buckwheat noodles, Porridge, Fried rice, Yakisoba, Quiche, Yorkshire
        puddings, Chicken Kiev, Bisquick, Flapjacks, Cheese blintzes
    """,
    "Keto": """
        Bread, Spaghetti, Jasmine rice, Potatoes, Sweet potatoes, Corn, Frozen corn,
        Black beans, Lentils, Chickpeas, Sugar, Brown sugar, Honey, Maple syrup,
        Bananas, Apples, Grapes, Oranges, Orange juice, Apple juice, Flour tortillas,
        Oatmeal, Quinoa, Corn tortillas, Rice noodles, Tortilla chips, Potato chips,
        Frozen peas, Butternut squash, Milk, Soda, Ice cream, Ketchup, BBQ sauce,
        Gluten-free bread, Raisins, Mangoes, Pineapple, Granola bars, Popcorn, Hummus,
        Beer, Milk chocolate, Dried cranberries, French fries, Oat milk, Strawberry jam,
        Vanilla yogurt, Peanut butter cups, Hot cocoa mix, Bread & butter pickles,
        Turkish delight, Condensed coconut milk, Mac and cheese, Onion rings, Chicken
        tenders, Mozzarella sticks, Yogurt covered almonds, Candied pecans, Lemon curd,
        Sweetcorn, Cannellini, Sultanas, Coconut water, Coffee creamer, Shells & cheddar
        cheese, Cheese puffs, Peanut brittle, Coconut macaroons, White baking chocolate,
        Flan, Cocktail sauce, Margarita mix
    """,
}


def _cases(foods: dict[str, str]) -> list[tuple[str, str]]:
    return [
        (diet, " ".join(name.split()))
        for diet, names in foods.items()
        for name in names.split(",")
    ]


@pytest.mark.parametrize(("diet", "food"), _cases(ALLOWED))
def test_a_food_that_fits_the_diet_is_allowed(diet: str, food: str) -> None:
    assert _diet(diet).allows(food)


@pytest.mark.parametrize(("diet", "food"), _cases(NOT_ALLOWED))
def test_a_food_that_breaks_the_diet_is_not_allowed(diet: str, food: str) -> None:
    assert not _diet(diet).allows(food)


@pytest.mark.parametrize(
    ("diet", "food", "category", "allowed"),
    [
        ("Vegetarian", "Chops", "Meat & Seafood", False),
        ("Vegetarian", "Chops", None, True),
        ("Vegetarian", "Smoked tofu", "Meat & Seafood", True),
        ("Vegan", "Smoked tofu", "Meat & Seafood", True),
        ("Vegan", "Babybel", "Dairy & Eggs", False),
        ("Vegan", "Oat milk", "Dairy & Eggs", True),
        ("Vegan", "Orange juice", "Dairy & Eggs", True),
        ("Vegetarian", "Babybel", "Dairy & Eggs", True),
        ("Gluten-free", "Boule", "Grains & Bread", False),
        ("Gluten-free", "Wild rice", "Grains & Bread", True),
        ("Gluten-free", "Corn tortillas", " grains & bread ", True),
        ("Keto", "Boule", "Grains & Bread", False),
        ("Keto", "Almond flour", "Grains & Bread", True),
        ("Keto", "Party mix", "Snacks", False),
        ("Keto", "Roasted almonds", "Snacks", True),
        ("Vegan", "Almond Milk Original", "Dairy & Eggs", True),
        ("Vegan", "Tofu Extra Firm", "Meat & Seafood", True),
        ("Gluten-free", "Almond meal", "Grains & Bread", True),
        ("Keto", "Almonds, roasted & salted", "Snacks", True),
        ("Keto", "Almonds Roasted & Salted", "Snacks", True),
        ("Keto", "Almond slices", "Snacks", True),
        ("Keto", "Almonds with sea salt", "Snacks", True),
        ("Keto", "Cheese puffs", "Snacks", False),
        ("Keto", "Peanut brittle", "Snacks", False),
        ("Keto", "Cocoa Puffs", "Grains & Bread", False),
        ("Gluten-free", "Cocoa Puffs", "Grains & Bread", False),
        ("Gluten-free", "Almond biscotti", "Grains & Bread", False),
        ("Gluten-free", "Potato loaf", "Grains & Bread", False),
        ("Gluten-free", "Wild rice blend", "Grains & Bread", True),
        ("Gluten-free", "Gluten-free loaf", "Grains & Bread", True),
        ("Gluten-free", "Masa harina", "Grains & Bread", True),
        ("Gluten-free", "Rice paper wrappers", "Grains & Bread", True),
        ("Gluten-free", "Rice pilaf", "Grains & Bread", False),
        ("Keto", "Pepitas", "Snacks", True),
        ("Keto", "Nori sheets", "Snacks", True),
        ("Vegetarian", "Tofu, extra firm", "Meat & Seafood", True),
        ("Vegetarian", "Veggie crumbles", "Meat & Seafood", True),
        ("Vegetarian", "Veggie patties", "Meat & Seafood", True),
        ("Vegetarian", "Mushroom swiss patties", "Meat & Seafood", False),
        ("Vegetarian", "Scotch eggs", "Meat & Seafood", False),
        ("Vegetarian", "Vegetarian-fed poussin", "Meat & Seafood", False),
    ],
)
def test_the_category_decides_when_the_name_does_not(
    diet: str, food: str, category: str | None, allowed: bool
) -> None:
    assert _diet(diet).allows(food, category) is allowed


@pytest.mark.parametrize(
    ("diet", "food", "allowed"),
    [
        ("Vegetarian", "Chicken egg rolls", False),
        ("Vegetarian", "Chicken eggs", True),
        ("Vegan", "Sour cream corn dip", False),
        ("Vegan", "Cream corn", True),
        ("Vegetarian", "Vegetarian-fed chicken breast", False),
        ("Vegetarian", "Ground turkey (vegetarian fed)", False),
        ("Vegetarian", "Vegetarian-fed eggs", True),
    ],
)
def test_a_safe_phrase_clears_only_the_words_it_covers(
    diet: str, food: str, allowed: bool
) -> None:
    assert _diet(diet).allows(food) is allowed


@pytest.mark.parametrize(
    ("diet", "foods", "allowed"),
    [
        ("Vegetarian", "Hot dogs, Hotdogs, Hot-dog", False),
        ("Vegetarian", "Corn dogs, Corndogs", False),
        ("Vegetarian", "Fish sticks, Fishsticks", False),
        ("Vegetarian", "Crab meat, Crabmeat", False),
        ("Vegetarian", "Beef burgers, Beefburgers", False),
        ("Vegetarian", "Rock fish, Rockfish", False),
        ("Vegetarian", "Veggie burger, Veggieburgers", True),
        ("Gluten-free", "Pot stickers, Potstickers", False),
        ("Gluten-free", "Pierogi, Pierogies", False),
        ("Gluten-free", "Cheez-It, Cheez-Its", False),
        ("Gluten-free", "Couscous, Cous cous", False),
        ("Gluten-free", "Doughnuts, Donuts", False),
        ("Gluten-free", "Loaf, Loaves", False),
        ("Keto", "Hash browns, Hashbrowns", False),
        ("Keto", "Barbecue sauce, Barbeque sauce", False),
        ("Keto", "Passion fruit, Passionfruit", False),
        ("Keto", "Monk fruit, Monkfruit", True),
        ("Vegan", "Soy milk, Soymilk, Soya milk", True),
        ("Vegan", "Coconut milk, Coconutmilk", True),
        ("Vegan", "Coconut yogurt, Coconut yoghurt", True),
        ("Vegan", "Greek yogurt, Greek yoghurt", False),
    ],
)
def test_every_spelling_of_a_food_gets_the_same_answer(
    diet: str, foods: str, allowed: bool
) -> None:
    assert {_diet(diet).allows(food) for food in foods.split(",")} == {allowed}


@pytest.mark.parametrize(
    ("diet", "foods", "allowed"),
    [
        (
            "Gluten-free",
            """
            Pizza cheese, Pizza blend shredded cheese, Sandwich ham, Sandwich cheese
            slices, Danish blue cheese, Danish bacon, Sandwich sliced pickles, Burrito
            seasoning, Cake frosting, Cookie icing, Pasta cooking water
            """,
            True,
        ),
        (
            "Gluten-free",
            """
            Cheese pizza, Ham sandwich, Sandwich ham and cheese, Cheese danish,
            Spaghetti with meat sauce, Fruit pie cherry, Macaroni cheese, Pizza with
            cheese, Cake flour
            """,
            False,
        ),
        (
            "Vegetarian",
            """
            Seafood boil seasoning, Chicken wing sauce, Hamburger dill chips, Hamburger
            dill pickles, Goat feta, King oyster mushrooms, Chicken egg whites, Burger
            cheese slices
            """,
            True,
        ),
        (
            "Vegetarian",
            """
            Chicken egg drop soup, Chicken egg noodle soup, Chicken and mushrooms, Goat,
            Goat curry, Fish sauce, Oyster sauce, Clam sauce, Chicken with rib seasoning
            """,
            False,
        ),
        ("Vegan", "Chocolate soy milk, Chocolate almond milk, Romano peppers", True),
        ("Vegan", "Chocolate milk, Milk chocolate almonds, Pecorino Romano", False),
        (
            "Keto",
            """
            Whole milk plain Greek yogurt, Raw milk cheddar, Goat's milk brie, Pizza
            cheese, Sandwich ham, Sugar cured ham, Orange mini peppers, Watermelon
            radishes, Apple-smoked bacon, Chicken apple sausage, Pineapple sage
            """,
            True,
        ),
        (
            "Keto",
            """
            Whole milk, Milk and cheese, Orange chicken, Apple slices, Bacon and apples,
            Honey glazed ham, Vanilla whole milk Greek yogurt
            """,
            False,
        ),
    ],
)
def test_a_word_that_describes_another_food_does_not_decide(
    diet: str, foods: str, allowed: bool
) -> None:
    answers = {food.strip(): _diet(diet).allows(food) for food in foods.split(",")}
    assert answers == dict.fromkeys(answers, allowed)


@pytest.mark.parametrize("answer", ["vegan", " Vegan ", "VEGAN"])
def test_the_diet_answer_ignores_case_and_spacing(answer: str) -> None:
    assert _diet(answer).name == "Vegan"


@pytest.mark.parametrize(
    "answer",
    ["High protein", "None", "", "Paleo", "Vegan curry", None, True, 3, [], {}],
)
def test_an_answer_that_names_no_restricting_diet_is_no_diet(answer: Any) -> None:
    assert requested_diet({"diet": answer}) is None


def test_a_missing_answer_is_no_diet() -> None:
    assert requested_diet({"meal": "Dinner"}) is None
