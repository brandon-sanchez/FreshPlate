"""Decide which foods fit the diet a cook picked.

Each diet is a list of food groups it leaves out. A group matches a food by
whole words, spaced or joined. A listed phrase counts only when no longer one
contains it, so "peanut butter" is not "butter". A name whose last words settle
nothing falls back to the food's category, so "cocoa puffs" are not cocoa. A food
that is unclear and commonly breaks the diet, such as plain "stock" for a
vegetarian, is left out.

A diet is a cooking preference. These rules read names, not labels, so they say
nothing about allergens or traces.

Sources: https://celiac.org/gluten-free-living/what-is-gluten/sources-of-gluten/
for gluten, and
https://nutritionsource.hsph.harvard.edu/healthy-weight/diet-reviews/ketogenic-diet/
for keto.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Mapping, Sequence
from itertools import combinations, product
from typing import Any, NamedTuple

_SEGMENT_BREAK = re.compile(r"[,;()]|\bfor\b")
_WORD = re.compile(r"[^\W_]+")
_COMPOUND_END = re.compile(
    r"(?<=\w\w)(?=(?:fish|meat|burger|bread|cake|fruit|wurst)s?\b)"
)
_LINKING_WORDS = frozenset({"with", "in", "on"})
_SPELLINGS = {
    "barbeque": "barbecue",
    "bbq": "barbecue",
    "blintze": "blintz",
    "catsup": "ketchup",
    "chicharrone": "chicharron",
    "doughnut": "donut",
    "fettuccini": "fettuccine",
    "gelatine": "gelatin",
    "halve": "half",
    "lasagne": "lasagna",
    "leave": "leaf",
    "linguini": "linguine",
    "loave": "loaf",
    "matzah": "matzo",
    "n": "and",
    "omelette": "omelet",
    "pierogy": "pierogi",
    "pitta": "pita",
    "soya": "soy",
    "yoghurt": "yogurt",
}


def _singular(word: str) -> str:
    if len(word) > 2 and word.endswith("s") and not word.endswith(("ss", "us")):
        word = word[:-1]
    if len(word) > 3 and word.endswith("ie"):
        return word[:-2] + "y"
    if len(word) > 3 and word.endswith(("oe", "she", "che", "xe", "sse")):
        return word[:-1]
    return word


def _words(name: str) -> list[str]:
    """Return a name's words, so its spelling variants compare equal.

    "Milk (oat)" and "Milk, oat" read as "oat milk", "Water for pasta" reads as
    "pasta water", "&" reads as "and", and "crabmeat" reads as "crab meat".
    """
    plain = "".join(
        char
        for char in unicodedata.normalize("NFKD", name.casefold().replace("&", " and "))
        if not unicodedata.combining(char) and char not in "'’"
    )
    singular = (
        _singular(word)
        for segment in reversed(_SEGMENT_BREAK.split(plain))
        for word in _WORD.findall(_COMPOUND_END.sub(" ", segment))
    )
    return [_SPELLINGS.get(word, word) for word in singular]


def _key(words: Iterable[str]) -> str:
    """Return one key for a phrase, so "hot dog" and "hotdog" compare equal."""
    return "".join(words)


def _phrases(text: str) -> frozenset[str]:
    return frozenset(_key(_words(phrase)) for phrase in text.split(","))


def _pairs(first: str, second: str) -> frozenset[str]:
    return frozenset(a + b for a, b in product(_phrases(first), _phrases(second)))


_FORM_WORDS = _phrases(
    """
    slice, shred, block, chunk, cube, piece, half, crumble, spear, flake, powder, sheet,
    strip, kernel, heart, meal, husk, pearl, groat, patty, scramble, blend, mix, snack,
    drink, beverage, roasted, salted, unsalted, cooked, raw, whole, natural, organic,
    plain, original, vanilla, unsweetened, firm, extra, barista, edition, and
    """
)


def _head_end(words: Sequence[str]) -> int:
    """Return the index just past the words that say what the food is.

    "Wild rice blend" and "rice with herbs" both end at "rice", because a form
    word such as "blend" doesn't change what the food is.
    """
    end = next(
        (i for i, word in enumerate(words) if word in _LINKING_WORDS), len(words)
    )
    while end and words[end - 1] in _FORM_WORDS:
        end -= 1
    return end


class _Descriptions(NamedTuple):
    """Foods that only describe a name with one of these endings.

    "Pizza" in "pizza blend cheese" says what the cheese is for.
    """

    foods: frozenset[str]
    endings: frozenset[str]

    def cover(self, phrase: str, rest: Sequence[str]) -> bool:
        """Return whether ``phrase`` describes ``rest``, the words after it."""
        return (
            phrase in self.foods
            and "and" not in rest
            and any(_key(rest[start:]) in self.endings for start in range(len(rest)))
        )


class _FoodGroup(NamedTuple):
    """Foods a diet leaves out together.

    Attributes:
        foods: Names that belong to the group.
        safe: Names that don't, though they hold a word from ``foods`` or are
            often filed under one of ``categories``.
        labels: Words that clear the whole name, such as "gluten free".
        descriptions: Names from ``foods`` that don't count before some endings.
        categories: Food categories whose foods belong to the group unless the
            name ends in one from ``safe``.
            Mirrors the food_categories seed in
            supabase/migrations/20260329180000_create_inventory_tables.sql.
    """

    foods: frozenset[str]
    safe: frozenset[str]
    labels: frozenset[str]
    descriptions: tuple[_Descriptions, ...] = ()
    categories: frozenset[str] = frozenset()

    def includes(self, words: Sequence[str], category: str) -> bool:
        """Return whether the food named by ``words`` belongs to the group."""
        listed = {
            (start, end): phrase
            for start, end in combinations(range(len(words) + 1), 2)
            if (phrase := _key(words[start:end])) in self.foods
            or phrase in self.safe
            or phrase in self.labels
        }
        found = {
            (start, end): phrase
            for (start, end), phrase in listed.items()
            if not any(
                (first, last) != (start, end) and first <= start and end <= last
                for first, last in listed
            )
        }
        if any(phrase in self.labels for phrase in found.values()):
            return False
        head_end = _head_end(words)
        if any(
            phrase not in self.safe
            and not any(
                description.cover(phrase, words[end:head_end])
                for description in self.descriptions
            )
            for (_, end), phrase in found.items()
        ):
            return True
        return category in self.categories and head_end not in {end for _, end in found}


class Diet(NamedTuple):
    """A diet that leaves foods out.

    Attributes:
        name: The diet as the app names it, such as "Gluten-free".
        excluded: The food groups the diet leaves out.
    """

    name: str
    excluded: tuple[_FoodGroup, ...]

    def allows(self, name: str, category: str | None = None) -> bool:
        """Return whether a food fits the diet, by its name and food category."""
        words = _words(name)
        filed_under = (category or "").strip().casefold()
        return not any(group.includes(words, filed_under) for group in self.excluded)


_PASTA = """
    pasta, noodle, spaghetti, penne, rotini, fusilli, macaroni, elbow, linguine,
    fettuccine, tagliatelle, pappardelle, rigatoni, ziti, farfalle, bucatini, cavatappi,
    orecchiette, angel hair, capellini, vermicelli, orzo, lasagna, lasagna noodle,
    cannelloni, manicotti, ditalini, mac, vermicelli noodle, stick noodle
"""
_BAKED_SWEETS = _phrases(
    """
    cake, cookie, brownie, muffin, scone, croissant, danish, pastry, doughnut, waffle,
    crepe, biscuit, cornbread, shortbread, gingerbread, banana bread, pie, cobbler,
    eclair, macaron, cinnamon roll, crescent roll, hawaiian roll, graham cracker, tart,
    strudel, turnover, churro, baklava, cannoli, beignet, blondie, blintz, cream puff,
    wafer, biscotti, ladyfinger, tiramisu, trifle
    """
)
_BAKED_SWEET_LOOKALIKES = _phrases(
    """
    rice cake, waffle fry, cookie butter, puff pastry, phyllo pastry, filo pastry, tart
    cherry, tart apple
    """
)
_FOR_BAKED_SWEETS = _Descriptions(
    _BAKED_SWEETS,
    _phrases("flour, spice, filling, frosting, icing, syrup, pumpkin, seasoning"),
)
_CHEESES = _phrases(
    """
    cheese, chevre, cheddar, mozzarella, parmesan, parmigiano, pecorino, romano, feta,
    brie, camembert, gouda, gruyere, swiss, provolone, monterey jack, pepper jack,
    colby, havarti, asiago, ricotta, mascarpone, cotija, queso, manchego, halloumi,
    burrata, boursin, velveeta, fontina, muenster, emmental, gorgonzola, roquefort,
    stilton, edam, neufchatel, paneer, grana padano, kraft single
    """
)
_ANIMAL_FREE = _phrases("vegan, plant based, animal free")

_MEAT = _phrases(
    """
    meat, poultry, beef, steak, brisket, sirloin, ribeye, tenderloin, veal, pork, ham,
    gammon, bacon, lardon, pancetta, guanciale, prosciutto, speck, sausage, brat,
    kielbasa, chorizo, andouille, merguez, hot dog, frankfurter, corn dog, pepperoni,
    salami, soppressata, mortadella, bologna, capicola, coppa, nduja, bresaola,
    pastrami, jerky, spam, cold cut, lamb, mutton, goat, venison, bison, elk, boar,
    rabbit, chicken, turkey, duck, goose, quail, pheasant, hen, breast, thigh, wing,
    drumstick, rib, liver, kidney, tripe, oxtail, sweetbread, pate, foie gras, carnitas,
    barbacoa, carne, pollo, jamon, al pastor, gyro, shawarma, mince, meatball, meatloaf,
    burger, hamburger, nugget, chicharron, chuck, flank, pot roast, boston butt, loin,
    filet, fillet, cutlet, t bone, porterhouse, wurst, wiener, frank, chipolata, spare
    rib, tri tip, kebab, kabob, souvlaki, schnitzel, katsu, char siu, cheesesteak,
    giblet, black pudding
    """
)
_FISH = _phrases(
    """
    fish, fish stick, fish finger, seafood, salmon, lox, tuna, ahi, cod, halibut,
    tilapia, trout, bass, snapper, mackerel, sardine, anchovy, herring, kipper, haddock,
    pollock, mahi mahi, grouper, flounder, sole, perch, branzino, barramundi, eel,
    unagi, orange roughy, shrimp, prawn, crab, lobster, clam, cockle, mussel, oyster,
    scallop, squid, calamari, octopus, caviar, roe, surimi, bonito, hake, plaice,
    turbot, arctic char, bream, pilchard, langoustine, scampi, ceviche
    """
)
_MADE_FROM_MEAT_OR_FISH = _phrases(
    """
    stock, broth, bouillon, consomme, demi glace, gravy, aspic, gelatin, jello,
    marshmallow, gummy, lard, tallow, suet, schmaltz, dripping, collagen,
    worcestershire, worcester sauce, caesar, nam pla, dashi, furikake, xo sauce,
    clamato, tom yum, thai curry paste, red curry paste, green curry paste, rice krispy
    treat, lucky charm
    """
)
_DISHES_USUALLY_WITH_MEAT_OR_FISH = _phrases(
    """
    kimchi, refried bean, baked bean, miso soup, french onion soup, split pea soup,
    instant ramen, instant noodle, cup noodle, dumpling, potsticker, gyoza, wonton, egg
    roll, taquito, tamale, pot pie, shepherd pie, cottage pie, bolognese, ragu, sloppy
    joe, canned chili, leftover chili, jambalaya, gumbo, scotch egg, sushi, poke bowl,
    paella, pad thai, carbonara, stroganoff, moussaka, cornish pasty, wedding soup,
    noodle soup, egg drop soup, chili with bean, chili no bean
    """
)
_OFTEN_FILED_UNDER_MEAT = _phrases(
    """
    tofu, tempeh, seitan, jackfruit, textured vegetable protein, tvp, soy curl, soyrizo,
    falafel, egg, cheese, halloumi, paneer, bean, lentil, chickpea, mushroom, hummus,
    veggie
    """
)
_MEAT_AND_FISH = _FoodGroup(
    foods=_MEAT | _FISH | _MADE_FROM_MEAT_OR_FISH | _DISHES_USUALLY_WITH_MEAT_OR_FISH,
    safe=_pairs(
        """
        vegetable, veggie, veg, mushroom, shiitake, porcini, portobello, cauliflower,
        eggplant, black bean, chickpea, lentil, beet, quinoa, nut, walnut, soy, tofu,
        tempeh, seitan, jackfruit, pea protein, coconut, carrot, kombu, seaweed
        """,
        """
        burger, sausage, bacon, chorizo, nugget, meatball, meatloaf, jerky, steak, hot
        dog, wing, rib, carnitas, barbacoa, mince, meat, gyro, shawarma, pepperoni,
        dumpling, potsticker, gyoza, wonton, egg roll, tamale, taquito, pot pie,
        bolognese, ragu, pate, stock, broth, bouillon, consomme, gravy, dashi, cutlet,
        filet, fillet, dog, kebab, schnitzel, katsu, sushi, paella, pad thai, suet,
        noodle soup
        """,
    )
    | _pairs("no chicken, no beef, not chicken, not beef", "stock, broth, bouillon")
    | _phrases(
        """
        corn stock, corn broth, tomato broth, bouillon vegetable, bouillon seasoned
        vegetable, kidney bean, chicken of the woods, hen of the woods, beef tomato,
        lamb lettuce, crab apple, goose berry, celery rib, steak fry, boar head, meat
        tenderizer, meat substitute, meat alternative, oyster cracker, swedish fish,
        goldfish, spinach nugget, broccoli nugget, vegetarian fed, franks redhot, franks
        hot sauce
        """
    )
    | _OFTEN_FILED_UNDER_MEAT,
    labels=_ANIMAL_FREE
    | _phrases(
        """
        vegetarian, meatless, meat free, fishless, fish free, gelatin free, mock, faux,
        beyond, impossible, gardein, tofurky, quorn, boca, morningstar, lightlife, field
        roast, chickn, chikn, chickenless, beefless
        """
    ),
    descriptions=(
        _Descriptions(_MEAT | _FISH, _phrases("seasoning, rub, spice, marinade")),
        _Descriptions(
            _phrases("burger, hamburger, hot dog"),
            _phrases("bun, roll, relish, pickle, chip, cheese"),
        ),
        _Descriptions(
            _phrases(
                """
                burger, hamburger, hot dog, chicken, wing, rib, steak, duck, sloppy joe,
                ragu
                """
            ),
            _phrases("sauce"),
        ),
        _Descriptions(
            _phrases("chicken, hen, duck, goose, quail, turkey"),
            _phrases("egg, egg white, egg yolk"),
        ),
        _Descriptions(_phrases("goat"), _CHEESES | _phrases("milk, butter, yogurt")),
        _Descriptions(
            _phrases("dumpling, gyoza, wonton, egg roll, potsticker"),
            _phrases("wrapper, skin"),
        ),
        _Descriptions(_phrases("oyster, lobster"), _phrases("mushroom")),
        _Descriptions(_phrases("sushi, pad thai"), _phrases("rice, noodle, nori")),
    ),
    categories=frozenset({"meat & seafood"}),
)

_MILK_FOODS = _phrases(
    """
    dairy, milk, buttermilk, milkshake, latte, cream, sour cream, creamer, half and
    half, whipped topping, cool whip, butter, ghee, margarine, yogurt, kefir, skyr,
    quark, labneh, lassi, raita, tzatziki, whey, casein, lactose, protein powder, creme,
    crema, ice cream, gelato, sherbet, custard, pudding, lemon curd
    """
)
_USUALLY_MADE_WITH_DAIRY = _BAKED_SWEETS | _phrases(
    """
    chocolate, hot cocoa, cocoa mix, peanut butter cup, caramel, toffee, fudge,
    butterscotch, nutella, hazelnut spread, dulce de leche, pesto, alfredo, bechamel,
    vodka sauce, tikka masala, ranch, naan, garlic bread, pizza, lasagna, ravioli,
    tortellini, quesadilla, mashed potato, scalloped potato, white baking, chocolate
    truffle, peanut butter chip, cappuccino, mousse, panna cotta, flan, ganache,
    buttercream, buttered, cheesy, cheesesteak, carbonara, gratin, cheez it, goldfish,
    cheeto, kit kat, twix
    """
)
_PLANTS = """
    almond, cashew, coconut, flax, hazelnut, hemp, macadamia, nut, oat, pea, peanut,
    pecan, pistachio, plant, rice, sesame, soy, walnut
"""
_OFTEN_FILED_UNDER_DAIRY = _phrases(
    """
    egg replacer, just egg, flax egg, tofu, tempeh, hummus, juice, sorbet, guacamole,
    salsa, oatly
    """
)
_DAIRY = _FoodGroup(
    foods=_MILK_FOODS | _CHEESES | _USUALLY_MADE_WITH_DAIRY,
    safe=_BAKED_SWEET_LOOKALIKES
    | _pairs(
        _PLANTS,
        """
        milk, drink, milk yogurt, milk kefir, milk creamer, milk cheese, milk ice cream,
        butter
        """,
    )
    | _pairs(
        "almond, cashew, coconut, oat, plant, soy, tofu",
        """
        yogurt, plain yogurt, whipped topping, cheese, cream, cream cheese, sour cream,
        whipped cream, whipping cream, creamer, kefir, mozzarella, parmesan, cheddar,
        ricotta, feta
        """,
    )
    | _pairs("dark, unsweetened, baking, bittersweet", "chocolate")
    | _pairs("pea, soy, plant, rice, hemp", "protein powder")
    | _phrases(
        """
        sunflower butter, pumpkin butter, seed butter, apple butter, cocoa butter, cacao
        butter, shea butter, butter bean, butter lettuce, butter nut squash, bread and
        butter pickle, cream of tartar, cream of coconut, cream of wheat, cream of rice,
        cream corn, cream style corn, cream soda, cream cracker, creamer potato, swiss
        chard, water kefir
        """
    )
    | _OFTEN_FILED_UNDER_DAIRY,
    labels=_ANIMAL_FREE
    | _phrases(
        """
        dairy free, non dairy, milk free, violife, daiya, miyokos, earth balance
        """
    ),
    descriptions=(
        _FOR_BAKED_SWEETS,
        _Descriptions(
            _phrases("pizza, lasagna"),
            _phrases("dough, crust, base, sauce, seasoning, noodle, sheet"),
        ),
        _Descriptions(_phrases("chocolate"), _pairs(_PLANTS, "milk")),
        _Descriptions(_phrases("romano"), _phrases("bean, pepper, tomato")),
    ),
    categories=frozenset({"dairy & eggs"}),
)

_EGGS_AND_HONEY = _FoodGroup(
    foods=_BAKED_SWEETS
    | _phrases(
        """
        egg, albumen, mayonnaise, mayo, aioli, miracle whip, hollandaise, bearnaise,
        tartar sauce, remoulade, thousand island, burger sauce, coleslaw, potato salad,
        macaroni salad, meringue, nougat, custard, lemon curd, eggnog, quiche, frittata,
        omelet, brioche, challah, french toast, fresh pasta, ravioli, tortellini, fried
        rice, honey, honeycomb, bee pollen, royal jelly, granola, egg white, macaroon,
        lo mein, chow mein, carbonara, spaetzle
        """
    )
    | _pairs("veggie, vegetarian", "burger, sausage, nugget, meatball, patty, bacon")
    | _phrases("quorn, morningstar"),
    safe=_BAKED_SWEET_LOOKALIKES
    | _phrases(
        """
        egg plant, egg replacer, just egg, flax egg, chia egg, honey dew, honey crisp,
        honey nut squash, honey mango, honey gold, honey tangerine, coleslaw mix
        """
    ),
    labels=_ANIMAL_FREE | _phrases("egg free, eggless"),
    descriptions=(_FOR_BAKED_SWEETS,),
)

_GRAINS_AND_FLOURS = _phrases(
    """
    wheat, wheatberry, barley, rye, spelt, farro, kamut, einkorn, emmer, durum,
    semolina, farina, triticale, bulgur, freekeh, couscous, tabbouleh, bran, flour, oat,
    oatmeal, oat milk, granola, muesli, cereal, cornflake, rice krispy, graham, grape
    nut, porridge
    """
)
_BREADS_AND_CRACKERS = _phrases(
    """
    bread, breadcrumb, breadstick, breaded, battered, tempura, panko, toast, crostini,
    bagel, baguette, bun, roll, loaf, ciabatta, focaccia, sourdough, brioche, challah,
    naan, roti, chapati, paratha, pita, lavash, saltine, matzo, crouton, stuffing,
    tortilla, wrap, cracker, pretzel, phyllo, filo, oreo, ritz, triscuit, goldfish,
    cheez it, pop tart, kit kat, twix, pumpernickel, hoagie, panini, crumpet, cone
    """
)
_NOODLES_AND_FILLED_DOUGHS = _phrases(
    f"""
    {_PASTA}, ramen, udon, soba, somen, lo mein, chow mein, ravioli, tortellini,
    gnocchi, dumpling, potsticker, gyoza, wonton, samosa, empanada, pierogi, yakisoba,
    spaetzle, pasty, shell and cheese, shell and cheddar, stuffed shell
    """
)
_DISHES_USUALLY_WITH_FLOUR = _phrases(
    """
    pizza, calzone, sandwich, burrito, quesadilla, nugget, fish stick, fish finger, corn
    dog, meatball, meatloaf, imitation crab, surimi, gravy, roux, bechamel, chowder,
    cream of mushroom, cream of chicken, cream of celery, spaghettio, rice a roni, fried
    rice, fried chicken, crispy chicken, chicken fried steak, popcorn chicken, chicken
    tender, chicken finger, chicken strip, cordon bleu, schnitzel, katsu, scotch egg,
    fish and chip, mozzarella stick, onion ring, fried onion, crispy onion, fritter,
    stroganoff, quiche, yorkshire pudding, chicken kiev, bisquick, flapjack
    """
)
_WHEAT_FOODS = (
    _GRAINS_AND_FLOURS
    | _BREADS_AND_CRACKERS
    | _BAKED_SWEETS
    | _NOODLES_AND_FILLED_DOUGHS
    | _DISHES_USUALLY_WITH_FLOUR
)
_WHEAT_LOOKALIKES = _pairs("lettuce, collard, egg, cheese", "wrap") | _phrases(
    """
    spaghetti squash, bread and butter pickle, rice bran, wheat grass, pork roll, fruit
    roll, stir fried chicken, cracker barrel, cracker cut, tart cherry, tart apple
    """
)
_FOR_WHEAT_FOODS = (
    _FOR_BAKED_SWEETS,
    _Descriptions(_phrases(_PASTA), _phrases("water, sauce, seasoning")),
    _Descriptions(
        _phrases("pizza, sandwich, burrito, bagel, danish"),
        _CHEESES | _phrases("butter, sauce, seasoning, spread, pickle"),
    ),
    _Descriptions(
        _phrases("sandwich, danish"), _phrases("ham, turkey, bacon, pepperoni, salami")
    ),
)
_GLUTEN_FREE_GRAINS = _phrases(
    """
    rice, risotto, arborio, basmati, jasmine, quinoa, corn, cornmeal, cornstarch,
    polenta, grits, hominy, masa, masa harina, millet, sorghum, teff, amaranth,
    buckwheat, kasha, tapioca, cassava, arrowroot, popcorn, taco shell, tostada, chia,
    flax, flaxseed, hemp, psyllium, lentil, bean, chickpea, pea, potato, nut, almond,
    coconut, seed, starch, sugar, cocoa, yeast, baking soda, baking powder
    """
)
_GLUTEN = _FoodGroup(
    foods=_WHEAT_FOODS
    | _phrases("""
        gluten, seitan, malt, malted, soy sauce, shoyu, black bean sauce, black bean
        garlic sauce, teriyaki, hoisin, ponzu, oyster sauce, gochujang, ssamjang, beer,
        ale, lager, stout, pilsner, ipa, budweiser, bud light, coors, miller lite,
        heineken, guinness, brewers yeast, marmite, vegemite, licorice, twizzler
        """)
    | _pairs("veggie, vegetarian", "burger, sausage, nugget, bacon"),
    safe=_WHEAT_LOOKALIKES
    | _pairs(
        """
        almond, amaranth, arrowroot, banana, bean, buckwheat, cassava, cauliflower,
        chickpea, coconut, corn, flax, flaxseed, garbanzo, gram, hazelnut, lentil,
        lupin, millet, nut, pea, peanut, plantain, potato, quinoa, rice, sorghum, soy,
        soybean, tapioca, teff, tigernut, yuca
        """,
        "flour, flour tortilla, flour cracker, tortilla, wrap, cracker",
    )
    | _pairs(
        """
        bean, cassava, cauliflower, chickpea, corn, edamame, lentil, millet, palm, pea,
        potato, quinoa, rice, sorghum, soybean, zucchini, kelp, konjac, shirataki,
        glass, cellophane, thread, pho, pad thai
        """,
        f"ramen, {_PASTA}",
    )
    | _pairs("rice, corn", "chex, chex cereal")
    | _phrases("""
        rice cake, rice roll, rice paper, rice paper roll, rice paper wrap, rice paper
        wrapper, cauliflower gnocchi, cauliflower pizza, cauliflower pizza crust,
        tortilla chip, 100 buckwheat soba, 100 buckwheat soba noodle, cream of rice
        cereal, cream of rice hot cereal, rye whiskey, wheat free, tamari, tamari soy
        sauce, ginger beer, root beer, ginger ale, waffle fry, sushi roll, summer roll
        """)
    | _GLUTEN_FREE_GRAINS,
    labels=_phrases("gluten free, gf, grain free, flourless"),
    descriptions=_FOR_WHEAT_FOODS,
    categories=frozenset({"grains & bread"}),
)
_LOW_CARB_STAPLES = _phrases(
    """
    almond, cashew, hazelnut, macadamia, nut, peanut, pecan, pistachio, walnut, coconut,
    seed, chia, flax, flaxseed, hemp, psyllium, konjac, shirataki, palm, cauliflower,
    cheese, jerky, meat stick, beef stick, pork rind, chicharron, pepperoni, salami,
    egg, olive, pickle, seaweed, nori, edamame, tofu, cocoa, yeast, baking soda, baking
    powder, butter, milk, tahini, guacamole, salsa, stevia, erythritol, monk fruit,
    sweetener, sunflower, pepita, cheese stick
    """
)
_LOW_CARB = _phrases("keto, low carb, zero carb")
_STARCHES = _FoodGroup(
    foods=_WHEAT_FOODS
    | _phrases("""
        rice, risotto, arborio, basmati, jasmine, paella, sushi, quinoa, corn, cornmeal,
        cornstarch, maize, popcorn, polenta, grits, hominy, masa, masa harina, millet,
        sorghum, teff, amaranth, buckwheat, kasha, starch, tapioca, boba, arrowroot,
        potato, tater tot, hash brown, fry, yam, cassava, yuca, yucca, taro, plantain,
        parsnip, chestnut, butternut, acorn squash, kabocha, delicata, winter squash,
        pea, bean, pinto, lentil, chickpea, garbanzo, hummus, falafel, dal, daal, dahl,
        chana, chip, taco shell, tostada, tamale, enchilada, nacho, mixed vegetable,
        veggie burger, puff, cannellini, succotash, sweet corn, corn flour
        """),
    safe=_WHEAT_LOOKALIKES
    | _pairs(
        "almond, coconut, flax, flaxseed, hazelnut, lupin, pecan, sesame, walnut",
        "flour, flour tortilla, flour cracker, tortilla, wrap, cracker",
    )
    | _pairs(
        "cauliflower, konjac, shirataki, miracle, palm, zucchini, kelp",
        f"rice, {_PASTA}",
    )
    | _pairs("cauliflower, broccoli", "rice, fried rice")
    | _pairs("cheese, parmesan, cheddar", "crisp")
    | _pairs("green, string, french, wax, runner, snap, long, romano", "bean")
    | _pairs("coffee, espresso, vanilla, cocoa, cacao, soy", "bean")
    | _pairs("bean", "sprout, curd, sauce")
    | _pairs("snow, snap, sugar snap", "pea")
    | _pairs("pea", "shoot, sprout, protein, milk")
    | _pairs("kale, cheese, coconut, pickle, chocolate, bread and butter", "chip")
    | _phrases("corn oil, jasmine tea, stir fry, water chestnut, cream of tartar")
    | _LOW_CARB_STAPLES,
    labels=_LOW_CARB,
    descriptions=(
        *_FOR_WHEAT_FOODS,
        _Descriptions(_phrases("rice"), _phrases("vinegar, wine")),
        _Descriptions(_phrases("fry"), _phrases("sauce, seasoning")),
    ),
    categories=frozenset({"grains & bread", "snacks"}),
)
_SWEETS = _phrases(
    """
    sugar, honey, syrup, molasses, treacle, agave, jam, jelly, preserve, marmalade,
    candy, gummy, chocolate, hot cocoa, cocoa mix, peanut butter cup, caramel, fudge,
    toffee, butterscotch, nougat, nutella, hazelnut spread, marshmallow, frosting,
    icing, sprinkle, dulce de leche, ice cream, gelato, sherbet, sorbet, popsicle,
    turkish delight, condensed coconut milk, frozen yogurt, custard, pudding, jello, pie
    filling, trail mix, bar, sweetened, white baking, brittle, praline, licorice,
    mousse, flan, panna cotta, macaroon, lemon curd, candied, frosted, covered, creamer
    """
)
_SUGARY_DRINKS = _phrases(
    """
    milk, buttermilk, milkshake, eggnog, soda, cola, coke, pepsi, sprite, dr pepper,
    mountain dew, kool aid, lemonade, limeade, punch, gatorade, sports drink, energy
    drink, sweet tea, tonic water, beer, lager, stout, ale, cider, mirin, port wine,
    dessert wine, sangria, liqueur, coconut water, cordial, margarita mix
    """
)
_SUGARY_CONDIMENTS = _phrases(
    """
    ketchup, barbecue sauce, teriyaki, hoisin, sweet chili, sweet and sour, duck sauce,
    cranberry sauce, chutney, relish, glaze, glazed, sweet pickle, bread and butter
    pickle, cocktail sauce
    """
)
_SUGARS = _FoodGroup(
    foods=_SWEETS
    | _SUGARY_DRINKS
    | _SUGARY_CONDIMENTS
    | _pairs(
        "vanilla, strawberry, blueberry, peach, fruit, flavored",
        """
        yogurt, greek yogurt, low fat yogurt, nonfat greek yogurt, whole milk yogurt,
        whole milk greek yogurt
        """,
    ),
    safe=_pairs(
        """
        almond, cashew, coconut, flax, hazelnut, hemp, macadamia, nut, pea, pistachio,
        soy, walnut
        """,
        "milk",
    )
    | _pairs("baking, club", "soda")
    | _phrases(
        """
        soda water, bicarbonate of soda, baking chocolate, sugar snap, sugar pumpkin,
        sugar substitute, cider vinegar, bar s, dill relish
        """
    ),
    labels=_LOW_CARB
    | _phrases("sugar free, no sugar, zero sugar, sugarless, unsweetened, diet, zero"),
    descriptions=(
        _Descriptions(
            _phrases("milk, buttermilk"), _CHEESES | _phrases("yogurt, kefir, ranch")
        ),
        _Descriptions(_phrases("sugar, honey"), _phrases("bacon, ham, turkey")),
    ),
)

_SWEET_FRUITS = _phrases(
    """
    fruit, juice, oj, nectar, smoothie, apple, applesauce, banana, grape, raisin, mango,
    pineapple, orange, mandarin, tangerine, clementine, satsuma, pear, peach, nectarine,
    plum, prune, apricot, cherry, kiwi, date, fig, pomegranate, papaya, guava, lychee,
    persimmon, melon, watermelon, cantaloupe, honeydew, dried cranberry, craisin, dried
    blueberry, dried strawberry, sultana, currant
    """
)
_SWEET_FRUIT = _FoodGroup(
    foods=_SWEET_FRUITS,
    safe=_pairs("lemon, lime, tomato, pickle, clam, in", "juice")
    | _phrases("monk fruit"),
    labels=_LOW_CARB,
    descriptions=(
        _Descriptions(
            _SWEET_FRUITS,
            _phrases(
                """
                tomato, pepper, radish, cauliflower, mint, sage, leaf, bacon, sausage,
                vinegar, oil, zest, peel, extract, seasoning, roughy
                """
            ),
        ),
    ),
)

_DIETS: Mapping[str, Diet] = {
    _key(_words(diet.name)): diet
    for diet in (
        Diet("Vegan", (_MEAT_AND_FISH, _DAIRY, _EGGS_AND_HONEY)),
        Diet("Vegetarian", (_MEAT_AND_FISH,)),
        Diet("Gluten-free", (_GLUTEN,)),
        Diet("Keto", (_STARCHES, _SUGARS, _SWEET_FRUIT)),
    )
}


def requested_diet(preferences: Mapping[str, Any]) -> Diet | None:
    """Return the diet the cook's ``diet`` answer names, or None.

    Mirrors the "Any diet goals?" options in
    mobile/components/recipe-preference-flow.tsx. "High protein" and "None"
    leave no food out, and neither does a missing answer or one the app can't
    send, so all of them return None.
    """
    answer = preferences.get("diet")
    return _DIETS.get(_key(_words(answer))) if isinstance(answer, str) else None
