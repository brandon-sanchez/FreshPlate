/** How far one press of a servings stepper moves the amount. */
export const SERVINGS_STEP = 0.5;

/** The most servings one row can record, matching `set_cook_eaters`. */
export const MAX_SERVINGS = 99;

const toHundredths = (value: number) => Math.round(value * 100) / 100;

const clamp = (value: number) => Math.min(MAX_SERVINGS, Math.max(0, toHundredths(value)));

/**
 * Returns `servings` moved one step up or down, kept between 0 and
 * {@link MAX_SERVINGS}.
 */
export function stepServings(servings: number, direction: 1 | -1): number {
  return clamp(servings + direction * SERVINGS_STEP);
}

/**
 * Reads a typed servings amount, accepting a comma as the decimal mark.
 *
 * @returns The amount rounded to hundredths and capped at
 *   {@link MAX_SERVINGS}, or `null` when the text isn't a number.
 */
export function parseServings(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (!/^\d*\.?\d*$/.test(trimmed) || !/\d/.test(trimmed)) return null;
  return clamp(Number(trimmed));
}

/** Formats servings with up to two decimals and no trailing zeros, such as "1", "1.5" or "0.75". */
export function formatServings(servings: number): string {
  return String(toHundredths(servings));
}

/** Who ate a cook, in the shape `set_cook_eaters` takes. */
export type CookEaters = {
  /** Household members who ate, each listed once with servings above 0. */
  members: { user_id: string; servings: number }[];
  /** Servings eaten by people outside the household. */
  guest_servings: number;
};

/**
 * Returns the eaters to save when the person ate `myself` servings and
 * guests ate `guests`, or `null` when nobody ate anything.
 */
export function eatersFor(userId: string, myself: number, guests: number): CookEaters | null {
  if (myself <= 0 && guests <= 0) return null;
  return {
    members: myself > 0 ? [{ user_id: userId, servings: myself }] : [],
    guest_servings: guests,
  };
}
