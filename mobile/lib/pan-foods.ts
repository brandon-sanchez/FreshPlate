import type { FoodArt } from "@/components/fridge-chef/food-art";

/** How a drawing is used in a pan: the main food, something beside it, or a sweet food. */
export type PanRole = "main" | "side" | "sweet";

type DrawnFood = Exclude<FoodArt, "pancake">;

type PanArt = {
  role: PanRole;
  /** Food names, in the singular, that the drawing stands for. */
  names: readonly string[];
  /** The "Any diet goals?" answers that leave the drawn food out. */
  breaks: readonly string[];
  /** A wider word a cook may use for the food. */
  kind?: "meat" | "dairy" | "green";
};

const MEAT = ["Vegan", "Vegetarian"] as const;
const ANIMAL = ["Vegan"] as const;
const STARCH = ["Keto"] as const;
const WHEAT = ["Keto", "Gluten-free"] as const;

const PAN_ART: Record<DrawnFood, PanArt> = {
  salmon: { role: "main", breaks: MEAT, kind: "meat", names: ["salmon", "trout", "fish", "cod", "tuna", "tilapia"] },
  chicken: { role: "main", breaks: MEAT, kind: "meat", names: ["chicken", "turkey", "drumstick"] },
  steak: { role: "main", breaks: MEAT, kind: "meat", names: ["steak", "beef", "pork", "lamb", "ham"] },
  egg: { role: "main", breaks: ANIMAL, names: ["egg"] },
  tofu: { role: "main", breaks: [], names: ["tofu", "tempeh"] },
  beans: { role: "main", breaks: STARCH, names: ["bean", "chickpea", "lentil"] },
  greens: { role: "side", breaks: [], kind: "green", names: ["spinach", "kale", "lettuce", "arugula", "chard", "basil", "cabbage", "green bean"] },
  broccoli: { role: "side", breaks: [], names: ["broccoli", "cauliflower"] },
  mushroom: { role: "side", breaks: [], names: ["mushroom"] },
  tomato: { role: "side", breaks: [], names: ["tomato"] },
  carrot: { role: "side", breaks: STARCH, names: ["carrot"] },
  pepper: { role: "side", breaks: [], names: ["bell pepper", "pepper", "capsicum"] },
  potato: { role: "side", breaks: STARCH, names: ["potato", "yam"] },
  onion: { role: "side", breaks: [], names: ["onion", "shallot"] },
  avocado: { role: "side", breaks: [], names: ["avocado"] },
  lemon: { role: "side", breaks: [], names: ["lemon"] },
  cheese: { role: "side", breaks: ANIMAL, kind: "dairy", names: ["cheese", "cheddar", "mozzarella", "parmesan", "feta"] },
  bread: { role: "side", breaks: WHEAT, names: ["bread", "bagel", "toast", "sourdough"] },
  rice: { role: "side", breaks: STARCH, names: ["rice"] },
  pasta: { role: "side", breaks: WHEAT, names: ["pasta", "spaghetti", "penne", "noodle", "macaroni", "egg noodle"] },
  yogurt: { role: "sweet", breaks: ANIMAL, kind: "dairy", names: ["yogurt", "yoghurt"] },
  oats: { role: "sweet", breaks: WHEAT, names: ["oat", "oatmeal", "granola"] },
  banana: { role: "sweet", breaks: STARCH, names: ["banana"] },
  blueberries: { role: "sweet", breaks: [], names: ["blueberry", "berry"] },
  strawberry: { role: "sweet", breaks: [], names: ["strawberry"] },
};

const MADE_INTO_SOMETHING_ELSE =
  /\b(broth|stock|sauce|soup|juice|milk|oil|vinegar|powder|flour|butter|paste|jam|chips?|crackers?|seasoning|flakes|dressing|ketchup|(black|white) pepper)\b/i;

const ART_BY_CATEGORY: Readonly<Record<string, DrawnFood>> = {
  Produce: "greens",
  "Meat & Seafood": "chicken",
  "Dairy & Eggs": "yogurt",
  "Grains & Bread": "bread",
};

const DRAWN_NAMES_LONGEST_FIRST = (Object.entries(PAN_ART) as [DrawnFood, PanArt][])
  .flatMap(([art, { names }]) => names.map((name) => ({ art, name })))
  .sort((a, b) => b.name.length - a.name.length);

function pattern(name: string, flags = "i"): RegExp {
  const plural = name.endsWith("y")
    ? `${name.slice(0, -1)}(?:y|ies)`
    : `${name}(?:s|es)?`;
  return new RegExp(`\\b${plural}\\b`, flags);
}

/** A food as the pan can show it. */
export type PanFood = {
  art: FoodArt;
  role: PanRole;
  /** True for a vegetable or lemon that no diet answer leaves out. */
  suitsAnyDiet: boolean;
};

/**
 * Returns the drawing for a food, matched by its name and then by its
 * category. Returns `null` for a food that neither one can show, such as
 * chicken broth or a drink, and for a food the diet answer leaves out.
 *
 * @param category - The food's category name, such as "Produce".
 * @param diet - The "Any diet goals?" answer, if any.
 */
export function panFood(
  food: string,
  category: string | null,
  diet?: string,
): PanFood | null {
  if (MADE_INTO_SOMETHING_ELSE.test(food)) return null;
  const named = DRAWN_NAMES_LONGEST_FIRST.filter(({ name }) =>
    pattern(name).test(food),
  );
  const art =
    named[0]?.art ?? (category === null ? undefined : ART_BY_CATEGORY[category]);
  if (!art) return null;
  const breaksDiet = [art, ...named.map((match) => match.art)].some(
    (match) => diet !== undefined && PAN_ART[match].breaks.includes(diet),
  );
  if (breaksDiet) return null;
  const { role, breaks } = PAN_ART[art];
  return { art, role, suitsAnyDiet: role === "side" && breaks.length === 0 };
}

/**
 * Finds the word in a cook's note that names a drawn food, as the cook typed
 * it. "Meat", "dairy" and "greens" name every food of that kind. Returns `null` when
 * the note doesn't mention the food.
 */
export function mentionOf(art: FoodArt, note: string): string | null {
  if (art === "pancake") return null;
  const { names, kind } = PAN_ART[art];
  for (const name of kind ? [...names, kind] : names) {
    const word = pattern(name).exec(note)?.[0];
    if (word) return word;
  }
  return null;
}

/**
 * Tells whether a note uses any word from a household food's own name, such
 * as "shrimp" for "Frozen shrimp".
 */
export function isNamedIn(food: string, note: string): boolean {
  const words = food.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  return words.some((word) => pattern(singular(word)).test(note));
}

function singular(word: string): string {
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.endsWith("oes")) return word.slice(0, -2);
  return word.replace(/([^s])s$/, "$1");
}

/** Returns a note without the names of drawn foods. */
export function withoutFoodNames(note: string): string {
  return DRAWN_NAMES_LONGEST_FIRST.reduce(
    (rest, { name }) => rest.replace(pattern(name, "gi"), " "),
    note,
  );
}
