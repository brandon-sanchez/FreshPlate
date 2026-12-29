/**
 * How this page load should behave, read once from the address bar:
 *
 * - `state`: a comma-separated list. See {@link DemoState}.
 * - `wait`: milliseconds a recipe request takes. Defaults to 24000.
 * - `scheme`: `light` or `dark`. Defaults to the system setting.
 * - `motion`: `reduce` or `full`. Defaults to the system setting.
 * - `ask`: starts making recipes for this request as soon as Recipes opens,
 *   such as `ask=Something quick`. Use it with `open=/recipes`.
 * - `open`: the route to start on, such as `/recipes`.
 */
const query = new URLSearchParams(
  typeof window === "undefined" ? "" : window.location.search,
);

/**
 * - `feed`: recipes made earlier are still there when the app opens.
 * - `empty`: no food and nothing saved.
 * - `loading`: food, saved recipes and earlier recipes never arrive.
 * - `error`: food and saved recipes fail to load.
 * - `recipe-error`: making recipes fails.
 * - `more-error`: the first recipes arrive, later ones fail.
 * - `save-error`: saving or removing a recipe fails.
 * - `waiting`: making recipes never finishes.
 * - `long`: very long names.
 * - `few`: one food and one recipe.
 * - `many`: 120 foods.
 */
export type DemoState =
  | "feed" | "empty" | "loading" | "error" | "recipe-error" | "more-error"
  | "save-error" | "waiting" | "long" | "few" | "many";

const states = new Set((query.get("state") ?? "").split(","));

/** Whether the address asks for `state`. */
export const has = (state: DemoState): boolean => states.has(state);
/** Milliseconds a recipe request takes. */
export const recipeWaitMs = Number(query.get("wait") ?? 24_000);
/** The forced color scheme, or `null` for the system's. */
export const scheme = query.get("scheme");
/** The forced motion setting, or `null` for the system's. */
export const motion = query.get("motion");
/** The route to start on, or `null` for the address itself. */
export const openRoute = query.get("open");
/** A recipe request to start with, or `null`. */
export const firstRequest = query.get("ask");
