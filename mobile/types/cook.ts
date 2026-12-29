import type { RecipeIngredient } from "@/types/recipes";

/** A food's stock unit family: grams, millilitres or a count. */
export type StockBase = "g" | "ml" | "each";

/** How a recipe ingredient converted into its food's stock base. */
export type CookLineMode = "draw" | "small" | "ask";

/** One recipe ingredient on a food, as `POST /api/cook/plan` returns it. */
export type CookPlanLine = {
  /** The ingredient's index in the recipe's ingredients. */
  line: number;
  /** The ingredient's name. */
  ingredient: string;
  /** The recipe's amount, 0 when the recipe gave none. */
  recipe_amount: number;
  /** The recipe's unit, such as "tbsp". */
  recipe_unit: string;
  /**
   * `draw` when the amount converted, `small` for a seasoning-sized amount
   * that is never drawn, or `ask` when the checklist asks how much was used.
   */
  mode: CookLineMode;
  /** For `draw`, the amount in the food's stock base; `null` otherwise. */
  stock_amount: number | null;
};

/** One food the recipe uses, with its stock and the amount to pre-fill. */
export type CookPlanFood = {
  food_id: string;
  name: string;
  stock_base: StockBase;
  /** The counted unit, such as "egg"; `null` unless `stock_base` is "each". */
  each_label: string | null;
  /** True for counted foods that can't be split, such as eggs. */
  whole_units_only: boolean;
  /** Unexpired stock in the food's stock base when the plan was made. */
  available: number;
  /** The amount the recipe takes, rounded up for whole-unit foods. */
  draw: number;
  /** True when a profile estimate went into `draw`. */
  estimated: boolean;
  /** Set when `draw` was rounded up, such as "Uses 2 eggs, recipe needs about 1.5". */
  rounding_note: string | null;
  /** The ingredients on this food, in recipe order. */
  lines: CookPlanLine[];
};

/** An ingredient the cook takes nothing from stock for. */
export type UntrackedIngredient = {
  line: number;
  name: string;
  /** `basic` for a kitchen basic, `not_in_kitchen` for a food with no stock left. */
  reason: "basic" | "not_in_kitchen";
};

/** Data of `POST /api/cook/plan`: the done-cooking checklist for one recipe. */
export type CookPlan = {
  foods: CookPlanFood[];
  untracked: UntrackedIngredient[];
};

/** Body of `POST /api/cook/plan`. */
export type CookPlanRequest = {
  household_id: string;
  ingredients: RecipeIngredient[];
};

/** One food a confirmed cook used, in the food's stock base. */
export type CookDeduction = {
  inventory_item_id: string;
  confirmed_amount: number;
  /** How much of `confirmed_amount` the checklist expected stock to cover. */
  expected_amount: number;
};

/** One recipe ingredient as cooked, recorded on the cook event. */
export type CookIngredientLine = {
  ingredient: string;
  inventory_item_id: string;
  recipe_amount: number;
  recipe_unit: string;
  mode: CookLineMode;
  stock_amount: number | null;
};

/** Body of `POST /api/cook/confirm`. */
export type CookConfirmationRequest = {
  household_id: string;
  operation_id: string;
  recipe_id: string;
  recipe_snapshot: Record<string, unknown>;
  deductions: CookDeduction[];
  lines: CookIngredientLine[];
};

/** The part of a confirmed cook the app reads from `POST /api/cook/confirm`. */
export type ConfirmedCook = {
  /** The recorded cook event, which "Who ate?" saves its answer to. */
  cook_event_id: string;
};

/** Body of `POST /api/cook/readiness`. */
export type CookReadinessRequest = {
  household_id: string;
  /** The recipe; its cook history joins on this id. */
  recipe_id: string;
  ingredients: RecipeIngredient[];
};

/**
 * Whether the kitchen covers one food a recipe needs:
 * - `ready`: the stock covers the whole amount.
 * - `low`: some stock is left, but less than the amount.
 * - `missing`: no food in stock matches the ingredient.
 * - `unknown`: some stock is left, but an amount can't be compared with it,
 *   such as 2 cups of a food counted in eggs. It doesn't block cooking.
 */
export type ReadinessState = "ready" | "low" | "missing" | "unknown";

/** One food a recipe needs, as `POST /api/cook/readiness` returns it. */
export type ReadinessFood = {
  /** The matched food; `null` when `state` is `missing`. */
  food_id: string | null;
  name: string;
  /** Indexes of the recipe ingredients this food covers. */
  lines: number[];
  state: ReadinessState;
  /** Unexpired stock in `unit`; 0 when missing. */
  available: number;
  /**
   * The amount the recipe takes in `unit`: the last cook's confirmed amount,
   * else the recipe's own estimate. `null` when missing or unknown.
   */
  needed: number | null;
  /** The food's stock unit, such as "g" or "egg"; `null` when missing. */
  unit: string | null;
};

/** Data of `POST /api/cook/readiness`. */
export type CookReadiness = {
  /** True when no food is `low` or `missing`, which enables the cook button. */
  ready: boolean;
  /** One entry per food the recipe draws on; kitchen basics are left out. */
  foods: ReadinessFood[];
};
