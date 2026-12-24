import { formatAmount } from "@/lib/amount";
import type { CookReadiness, ReadinessFood } from "@/types/cook";

/**
 * Returns each recipe ingredient's food readiness, keyed by the ingredient's
 * index. Kitchen basics have no entry.
 */
export function readinessByLine(
  readiness: CookReadiness,
): Map<number, ReadinessFood> {
  return new Map(
    readiness.foods.flatMap((food) =>
      food.lines.map((line) => [line, food] as const),
    ),
  );
}

type ReadinessPillContent = {
  label: string;
  blocksCooking: boolean;
};

/**
 * Returns the pill for a food: "Missing", "Low - have 1 egg of 3 eggs", or
 * "Can't check this one" when the recipe's amount can't be compared with
 * stock. Returns `null` for a covered food, which shows no pill.
 */
export function readinessPill(food: ReadinessFood): ReadinessPillContent | null {
  if (food.state === "missing") return { label: "Missing", blocksCooking: true };
  if (food.state === "unknown") return { label: "Can't check this one", blocksCooking: false };
  if (food.state === "ready" || food.unit === null || food.needed === null) {
    return null;
  }
  return {
    label: `Low - have ${formatAmount(food.available, food.unit, false)} of ${formatAmount(food.needed, food.unit, false)}`,
    blocksCooking: true,
  };
}

/** Returns "Cooked 3×" for a recipe cooked at least once, else `null`. */
export function cookedLabel(count: number): string | null {
  return count > 0 ? `Cooked ${count}×` : null;
}

/** What decides whether a recipe's cook button is enabled, and its label. */
export type CookGate = {
  /** The readiness check; `undefined` while it loads or after it fails. */
  readiness: CookReadiness | undefined;
  /** True when the readiness check failed. */
  failed: boolean;
  /** How many times the household has cooked the recipe. */
  cookedCount: number;
};

/**
 * Returns the cook button of a recipe that isn't the active cook: its label,
 * whether it is enabled, and a note to show beside it, or `null` for none.
 * It reads "Cook Again" once the recipe has been cooked, else "Cook this",
 * and is enabled only when no tracked ingredient is missing or low.
 */
export function cookButton(gate: CookGate): {
  label: string;
  enabled: boolean;
  note: string | null;
} {
  const label = gate.cookedCount > 0 ? "Cook Again" : "Cook this";
  if (gate.failed) {
    return { label, enabled: false, note: "Couldn't check your kitchen. Try again in a moment." };
  }
  if (!gate.readiness) return { label, enabled: false, note: null };
  return gate.readiness.ready
    ? { label, enabled: true, note: null }
    : { label, enabled: false, note: "Restock what's missing or low to cook this." };
}
