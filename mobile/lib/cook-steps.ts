import {
  formatIngredientAmount,
  formatIngredientName,
  readRecipeSteps,
  splitStepInstruction,
} from "@/lib/recipe-format";
import type { RecipeIngredient, RecipeSuggestion } from "@/types/recipes";

/** One ingredient a cook-mode step uses, ready to show. */
export type CookStepIngredient = {
  /** The name as it reads after the amount, such as "Lemon". */
  name: string;
  /** The amount as a cook says it, such as "3 cloves". */
  amount: string;
  /** How to prepare it, such as "minced", or `null` when it needs nothing. */
  prep: string | null;
};

/** One step of a recipe as cook mode shows it, one step per screen. */
export type CookStep = {
  /** The meal component the step works on, such as "Rice", or `null`. */
  phase: string | null;
  /** The short action heading, or `null` for a one-line instruction. */
  heading: string | null;
  /** The instruction's sentences, or the whole instruction when it is one line. */
  body: string;
  /** Why the step matters, or `null`. */
  why: string | null;
  /** What the cook sees, smells or tests when the step is done, or `null`. */
  donenessCue: string | null;
  /** The step's timer length in minutes, or `null` when the step is untimed. */
  minutes: number | null;
  /** The ingredients the step uses, in the order the step names them. */
  uses: CookStepIngredient[];
};

const MS_PER_SECOND = 1000;

function text(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

function usedIngredients(
  ingredients: RecipeIngredient[],
  ids: string[],
): CookStepIngredient[] {
  const used: RecipeIngredient[] = [];
  for (const id of ids) {
    for (const ingredient of ingredients) {
      if (ingredient.inventory_item_id === id && !used.includes(ingredient)) {
        used.push(ingredient);
      }
    }
  }
  return used.map((ingredient) => ({
    name: formatIngredientName(ingredient),
    amount: formatIngredientAmount(ingredient),
    prep: text(ingredient.prep),
  }));
}

/**
 * Returns a recipe's steps as cook mode shows them, whichever shape the
 * recipe was saved in.
 *
 * A step's `uses` ids resolve to every ingredient drawing on that food, each
 * listed once; ids no ingredient carries are dropped. String-step recipes
 * have no headings and no ingredients per step.
 */
export function readCookSteps(recipe: RecipeSuggestion): CookStep[] {
  return readRecipeSteps(recipe.steps).map((step) => {
    const minutes = step.minutes;
    return {
      ...splitStepInstruction(step.instruction),
      phase: text(step.phase),
      why: text(step.why),
      donenessCue: text(step.doneness_cue),
      minutes:
        typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0
          ? minutes
          : null,
      uses: usedIngredients(recipe.ingredients, step.uses ?? []),
    };
  });
}

/**
 * Returns a timer's remaining time as a clock reads it: "4:05" under an hour,
 * "1:02:05" from an hour.
 *
 * @param ms - Remaining milliseconds. Partial seconds round up, so a timer
 *   reads "0:00" only once it has ended. Negative values read "0:00".
 */
export function formatTimer(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / MS_PER_SECOND);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  if (hours === 0) return `${minutes}:${seconds}`;
  return `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`;
}
