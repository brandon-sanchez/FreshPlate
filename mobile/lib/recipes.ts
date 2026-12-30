import { RECIPE_PREFERENCE_KEYS } from "@/types/recipes";
import type {
  RecipeFeedSessionRequest,
  RecipeIngredient,
  RecipePreferences,
  RequestedDish,
} from "@/types/recipes";

/**
 * The most characters a typed recipe request (`RecipePreferences.occasion`)
 * may have, on every screen that takes one.
 */
export const RECIPE_REQUEST_MAX_LENGTH = 160;

/**
 * Returns whether a recipe ingredient is one of the household's kitchen basics,
 * such as salt. The backend gives an ingredient a null food id only when it is
 * a basic (`FoodLabels.resolve`), so cooking never deducts these.
 */
export function isKitchenBasic(ingredient: RecipeIngredient): boolean {
  return ingredient.inventory_item_id === null;
}

const PREFERENCE_LABELS: Readonly<Record<string, string>> = {
  "<15 min": "Under 15 min",
  "<30 min": "Under 30 min",
  "<60 min": "Under an hour",
  "I have all night": "All night",
};

/** Returns how an answer reads on screen. Requests keep the answer itself. */
export function preferenceLabel(answer: string): string {
  return PREFERENCE_LABELS[answer] ?? answer;
}

/**
 * Returns what a set of recipes was made for, in words: the cook's own request
 * and answers, or the kitchen when there were none.
 *
 * @param foodCount - Foods with unexpired stock, as `countUsableFoods` counts them.
 */
export function recipeRequestLabel(
  foodCount: number,
  preferences: RecipePreferences,
): string {
  const request = preferences.occasion?.trim();
  const answers = RECIPE_PREFERENCE_KEYS.flatMap((key) => {
    const answer = key === "occasion" ? undefined : preferences[key]?.trim();
    return answer ? [preferenceLabel(answer)] : [];
  });
  const parts = request ? [request, ...answers] : answers;
  if (parts.length > 0) return parts.join(" · ");
  return `From your ${foodCount} ${foodCount === 1 ? "food" : "foods"}`;
}

/** Returns the request body that starts a recipe feed for the household. */
export function buildRecipeFeedSessionRequest(
  householdId: string,
  preferences: RecipePreferences,
): RecipeFeedSessionRequest {
  return { household_id: householdId, preferences };
}

const DEFAULT_MAIN_SUGGESTION = "a protein, pasta or rice";

// Keys are the "Diet" answers in RECIPE_QUESTIONS.
const MAIN_SUGGESTION_BY_DIET: Readonly<Record<string, string>> = {
  Vegan: "beans, tofu, lentils or pasta",
  Vegetarian: "eggs, beans, tofu or pasta",
  Keto: "meat, fish, eggs or cheese",
  "Gluten-free": "a protein, rice or potatoes",
  "High protein": "chicken, fish, eggs, beans or tofu",
};

/**
 * Why a recipe feed ended: it still shows recipes, the cook dismissed every
 * card it loaded, or the kitchen couldn't make the dish the session asked for.
 */
export type RecipeFeedEnding =
  | { kind: "showing" }
  | { kind: "dismissed" }
  | { kind: "empty"; dish: RequestedDish };

/** The title and message at the end of a recipe feed. */
export type RecipeFeedEndingCopy = { title: string; message: string };

const NEW_IDEAS = "Change your request for new ideas, or add more foods.";

const EMPTY_COPY: Readonly<
  Record<RequestedDish, (diet?: string) => RecipeFeedEndingCopy>
> = {
  meal: (diet) => {
    const main =
      (diet && MAIN_SUGGESTION_BY_DIET[diet]) || DEFAULT_MAIN_SUGGESTION;
    return {
      title: "Not enough for a full meal",
      message: `Add a main to build a meal around, such as ${main}, or change your request.`,
    };
  },
  snack: () => ({
    title: "Not enough for a snack",
    message:
      "Add something to snack on, such as fruit, nuts or crackers, or change your request.",
  }),
  dessert: () => ({
    title: "Not enough for a dessert",
    message:
      "Add something sweet to build a dessert around, such as fruit, chocolate or oats, or change your request.",
  }),
};

/**
 * Returns the copy for the end of a recipe feed.
 *
 * An empty meal feed suggests a main that fits the diet answer.
 *
 * @param ending - Why the feed ended, from `useRecipeFeed`.
 * @param diet - The "Diet" answer, if any.
 */
export function recipeFeedEndingCopy(
  ending: RecipeFeedEnding,
  diet?: string,
): RecipeFeedEndingCopy {
  switch (ending.kind) {
    case "showing":
      return {
        title: "That's all for now",
        message: NEW_IDEAS,
      };
    case "dismissed":
      return {
        title: "You've seen them all",
        message: NEW_IDEAS,
      };
    case "empty":
      return EMPTY_COPY[ending.dish](diet);
  }
}
