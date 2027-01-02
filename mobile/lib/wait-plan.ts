import type { FoodArt } from "@/components/fridge-chef/food-art";
import { tossesBy } from "@/lib/chef-motion";
import { isDueSoon } from "@/lib/expiry";
import type { FoodRow } from "@/lib/foodRows";
import { mentionOf, panFood, type PanFood } from "@/lib/pan-foods";
import { RECIPE_FEED_REQUEST_TIMEOUT_MS } from "@/lib/recipe-feed-api";
import type { RecipePreferences, RecipeSuggestion } from "@/types/recipes";

/** What the screen says and what the pan holds from one toss to the next. */
export type WaitStep = {
  title: string;
  text: string;
  /** The food at each of the pan's four places. `null` leaves a place empty. */
  pan: readonly (FoodArt | null)[];
};

type KitchenFood = PanFood & { name: string; days: number | null };
type Fact = { text: string; art?: FoodArt };

const SAY = {
  request: ["Looking for {x}", "Finding you {x}", "You asked for {x}"],
  asked: ["You asked for {x}", "Looking for recipes with {x}", "Finding recipes that use {x}"],
  avoid: ["You asked for no {x}", "Your note says no {x}"],
  note: ["Reading your note"],
  soon: ["Your {x} should be used soon", "Looking for ways to use up your {x}", "Finding a use for your {x}"],
  kitchen: ["Checking the foods you have", "Looking through your kitchen", "Checking what’s in your kitchen"],
  long: ["This is taking longer than usual", "You can use other pages while you wait"],
  longer: ["Sorry for the wait", "We’re still working on your recipes"],
} as const;

const ANSWER_WORDS: Readonly<Record<string, string>> = {
  "<15 min": "quick",
  "<30 min": "quick",
  Comfort: "cozy",
  "Light & clean": "light",
  Adventurous: "new",
  Fancy: "fancy",
  "High protein": "high-protein",
  Keto: "keto",
  Vegan: "vegan",
  Vegetarian: "vegetarian",
  "Gluten-free": "gluten-free",
  Mediterranean: "Mediterranean",
  "East Asian": "East Asian",
  Italian: "Italian",
  Mexican: "Mexican",
  "South Asian": "South Asian",
};

const MAX_CHARACTERS_PER_ROW = 43;
const MAX_ANSWER_WORDS = 2;
const TOSSES_PER_LINE = 2;
const LONG_WAIT_TOSS = 5;
const LONGER_WAIT_TOSS = 9;
const STEPS_IN_LONGEST_WAIT =
  tossesBy(RECIPE_FEED_REQUEST_TIMEOUT_MS / 1000) + 1;

const RULES_OUT =
  /\b(no|not|non|without|hates?|avoid|allerg\w*|dislikes?|don.?t|doesn.?t|can.?t|skip|except|never|isn.?t|sick of|tired of|free)\b/i;

function splitWantedFromRuledOut(note: string) {
  const wanted: string[] = [];
  const ruledOut: string[] = [];
  for (const sentence of note.split(/[.;!]|\bbut\b/i)) {
    (RULES_OUT.test(sentence) ? splitAtRule(sentence) : [sentence, ""]).forEach(
      (part, index) => {
        if (part.trim()) (index === 0 ? wanted : ruledOut).push(part);
      },
    );
  }
  return { wanted: wanted.join(". "), ruledOut: ruledOut.join(". ") };
}

function splitAtRule(sentence: string): [string, string] {
  const comma = sentence.split(",");
  const first = comma.findIndex((part) => RULES_OUT.test(part));
  return [comma.slice(0, first).join(","), comma.slice(first).join(",")];
}

function requestPhrase({ time, mood, diet, cuisine, meal }: RecipePreferences) {
  const words = [time, mood, diet, cuisine].flatMap(
    (answer) => ANSWER_WORDS[answer ?? ""] ?? [],
  );
  if (!meal && words.length === 0) return null;
  const phrase = [...words.slice(-MAX_ANSWER_WORDS), meal?.toLowerCase() ?? "food"].join(" ");
  if (!meal || (words.length === 0 && meal !== "Snack")) return phrase;
  return `${/^[aeiou]/i.test(phrase) ? "an" : "a"} ${phrase}`;
}

type Pick = (wordings: readonly string[], x?: string) => string | null;

function pickWith(random: () => number): Pick {
  return (wordings, x = "") => {
    const lines = wordings
      .map((wording) => wording.replace("{x}", x))
      .filter((line) => line.length <= MAX_CHARACTERS_PER_ROW);
    return lines[Math.floor(random() * lines.length)] ?? null;
  };
}

function kitchenFoods(rows: readonly FoodRow[], diet?: string): KitchenFood[] {
  return rows.flatMap((row) => {
    if (row.urgency === "expired") return [];
    const drawn = panFood(row.name, row.category?.name ?? null, diet);
    return drawn ? [{ ...drawn, name: row.name.toLowerCase(), days: row.days }] : [];
  });
}

function panOf(
  foods: readonly KitchenFood[],
  { meal, diet }: RecipePreferences,
  turn: number,
  featured?: FoodArt,
): WaitStep["pan"] {
  const of = (...roles: PanFood["role"][]) => [
    ...new Set(foods.filter((f) => roles.includes(f.role)).map((f) => f.art)),
  ];
  const sweet = of("sweet");
  const savory = of("main", "side");
  const isSweet =
    sweet.length > 0 &&
    (meal === "Dessert" ||
      savory.length === 0 ||
      (featured !== undefined && sweet.includes(featured)) ||
      ((meal === "Breakfast" || meal === "Snack") && turn % 2 === 1));
  const mains = isSweet ? sweet : of("main");
  const sides = isSweet ? sweet : of("side");
  const chosen = new Set<FoodArt>(featured ? [featured] : []);
  if (mains.length && !(featured && mains.includes(featured))) {
    chosen.add(mains[turn % mains.length]);
  }
  for (let i = 0; i < sides.length && chosen.size < 3; i++) {
    chosen.add(sides[(turn * 2 + i) % sides.length]);
  }
  return arrange([...chosen]) ?? [diet ? "greens" : "pancake", null, null, null];
}

function arrange([first, second, third]: FoodArt[]): WaitStep["pan"] | null {
  if (!first) return null;
  if (!second) return [first, null, null, null];
  return [first, second, third ?? second, second];
}

/**
 * Returns the foods that land on the plate for a recipe, drawn from its
 * ingredients, or `null` when none of them has a drawing.
 */
export function dishOf(recipe: RecipeSuggestion): WaitStep["pan"] | null {
  const drawn = recipe.ingredients.flatMap(
    ({ name }) => panFood(name, null) ?? [],
  );
  const mainsFirst = [
    ...drawn.filter(({ role }) => role === "main"),
    ...drawn.filter(({ role }) => role !== "main"),
  ];
  return arrange([...new Set(mainsFirst.map(({ art }) => art))]);
}

/** What {@link planWait} reads to plan a wait. */
export type WaitInput = {
  preferences: RecipePreferences;
  /** The household's foods, as `stackLots` returns them. */
  foods: readonly FoodRow[];
  /** True when the cook pressed "Try again" after a failure. */
  again?: boolean;
  /** Picks between wordings. Defaults to `Math.random`. */
  random?: () => number;
};

/**
 * Plans what one wait for recipes says and cooks, one step per toss. The last
 * step covers any time left.
 *
 * The words state only what the app knows and never suggest a dish. The pan
 * leaves out household foods that the diet answer or the cook's note rules
 * out. When none are left it holds a pancake, or greens with a diet answer.
 */
export function planWait({
  preferences,
  foods: rows,
  again = false,
  random = Math.random,
}: WaitInput): WaitStep[] {
  const pick = pickWith(random);
  const note = preferences.occasion?.trim() ?? "";
  const { wanted, ruledOut } = splitWantedFromRuledOut(note);
  const drawn = kitchenFoods(rows, preferences.diet);
  const avoided = drawn.flatMap(({ art }) => mentionOf(art, ruledOut) ?? []);
  const foods = drawn.filter(({ art }) => mentionOf(art, ruledOut) === null);
  const asked = foods.find(({ art }) => mentionOf(art, wanted) !== null);
  const request = requestPhrase(preferences);

  const facts: Fact[] = [];
  const say = (kind: keyof typeof SAY, x?: string, art?: FoodArt) => {
    const text = pick(SAY[kind], x);
    if (text) facts.push({ text, art });
    return text !== null;
  };
  if (asked) {
    say("asked", mentionOf(asked.art, wanted)?.toLowerCase(), asked.art);
  }
  if (request) say("request", request);
  if (avoided.length > 0) say("avoid", avoided[0].toLowerCase());
  else if (note && !asked) say("note");
  foods
    .filter(({ art, days }) => isDueSoon(days) && art !== asked?.art)
    .some(({ name, art }) => say("soon", name, art));
  say("kitchen");

  const long = pick(SAY.long) ?? "";
  const longer = pick(SAY.longer) ?? "";
  return Array.from({ length: STEPS_IN_LONGEST_WAIT }, (_, toss) => {
    const line = Math.floor(toss / TOSSES_PER_LINE);
    const fact = facts[Math.min(line, facts.length - 1)];
    const isLong = toss >= LONG_WAIT_TOSS;
    const startsLine = toss % TOSSES_PER_LINE === 0 && line < facts.length;
    return {
      title: isLong ? "Still cooking" : again ? "Trying that again" : "Cooking up ideas",
      text: toss >= LONGER_WAIT_TOSS ? longer : isLong ? long : fact.text,
      pan: panOf(foods, preferences, toss, startsLine && !isLong ? fact.art : undefined),
    };
  });
}
