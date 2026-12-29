import type { RecipeSuggestion } from "@/types/recipes";
import { categories, liveLots, lots, type Lot } from "./kitchen";
import { has, recipeWaitMs } from "./options";
import { made, photoUrl, saved } from "./recipes";
import { HOUSEHOLD_ID, USER_ID } from "./session";

type Row = Record<string, unknown>;
type Body = Record<string, any>;

const PAGE_SIZE = 5;
const FAR_FUTURE = "2099-01-01T00:00:00Z";
let basics = ["Salt", "Black pepper", "Olive oil", "Butter"].map((name, index) => ({
  id: `basic-${index}`, household_id: HOUSEHOLD_ID, name, created_at: `2026-01-0${index + 1}`,
}));

const reply = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const down = () => reply({ error: "Unavailable", code: "AI_UNAVAILABLE", message: "Unavailable" }, 503);
const broken = () => reply({ code: "XX000", message: "Unavailable" }, 500);
const never = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    const stop = () => reject(new DOMException("Aborted", "AbortError"));
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop);
  });
const wait = (ms: number, signal: AbortSignal) =>
  Promise.race([new Promise<void>((resolve) => setTimeout(resolve, ms)), never(signal)]);

/** Answers a request the way the real database or recipe service would. */
export async function answer(request: Request, url: URL): Promise<Response> {
  const text = await request.clone().text();
  const body: Body = text ? JSON.parse(text) : {};
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    await wait(180, request.signal);
    return callFunction(url.pathname.split("/").pop()!, body);
  }
  if (url.pathname.startsWith("/rest/v1/")) return table(request, url, body);
  if (url.pathname.startsWith("/api/")) return service(request, url.pathname, body);
  return reply({});
}

async function table(request: Request, url: URL, body: Body): Promise<Response> {
  const name = url.pathname.split("/").pop()!;
  const kitchenData = ["lots", "foods", "food_stock", "saved_recipes"].includes(name);
  if (kitchenData && has("loading")) return never(request.signal);
  await wait(request.method === "GET" ? 220 : 260, request.signal);
  if (request.method !== "GET") return write(name, request.method, url, body);
  if (kitchenData && has("error")) return broken();
  const rows = read(name);
  const single = request.headers.get("Accept")?.includes("vnd.pgrst.object");
  return reply(single ? rows[0] ?? null : rows);
}

function read(name: string): Row[] {
  switch (name) {
    case "household_members": return [{ household_id: HOUSEHOLD_ID }];
    case "profiles": return [{ id: USER_ID, display_name: "Sam Rivera", avatar_url: null }];
    case "food_categories": return categories;
    case "kitchen_basics": return basics;
    case "saved_recipes": return saved;
    case "lots": return liveLots().sort(bySoonest);
    case "foods": return liveLots().map(({ food, ...lot }) => ({
      ...food, name_key: food.name.toLowerCase(), category_id: food.category.id,
      grams_per_each: null, ml_per_each: null, archived_at: null, merged_into_id: null, lots: [lot],
    }));
    case "food_stock": return liveLots().map(({ food, quantity }) => ({ ...food, available: quantity }));
    case "food_units": {
      const garlic = lots.find((lot) => lot.food.name === "Garlic");
      return garlic ? [{ food_id: garlic.food.id, unit_key: "clove", base_per_unit: 0.1 }] : [];
    }
    default: return [];
  }
}

const bySoonest = (a: Lot, b: Lot) =>
  (a.expiration_date ?? "9999").localeCompare(b.expiration_date ?? "9999");

function write(name: string, method: string, url: URL, body: Body): Response {
  const id = url.searchParams.get("id")?.replace("eq.", "");
  if (name === "saved_recipes") {
    if (has("save-error")) return broken();
    if (method === "POST") {
      saved.unshift({ id: `saved-${body.recipe_id}`, created_at: new Date().toISOString(), ...body } as (typeof saved)[number]);
      return reply(null, 201);
    }
    const recipeId = url.searchParams.get("recipe_id")?.replace("eq.", "");
    const index = saved.findIndex((row) => row.recipe_id === recipeId);
    if (index >= 0) saved.splice(index, 1);
    return reply(null, 204);
  }
  if (name === "kitchen_basics") {
    if (method === "POST") basics = [...basics, { id: `basic-${Date.now()}`, created_at: "2027", ...body } as (typeof basics)[number]];
    else basics = basics.filter((row) => row.id !== id);
    return reply(null, method === "POST" ? 201 : 204);
  }
  const lot = lots.find((row) => row.id === id);
  if (name === "lots" && lot) {
    if (method === "DELETE") lot.depleted_at = new Date().toISOString();
    else Object.assign(lot, body);
    return reply([{ id }]);
  }
  return reply(null, method === "POST" ? 201 : 204);
}

function callFunction(name: string, body: Body): Response {
  const chosen = lots.filter((lot) => body.p_lot_ids?.includes(lot.id) || lot.id === body.p_lot_id);
  if (name === "deplete_lots") for (const lot of chosen) lot.depleted_at = new Date().toISOString();
  if (name === "restore_lots") for (const lot of chosen) lot.depleted_at = null;
  if (name === "set_lot_remaining") for (const lot of chosen) lot.quantity = body.p_quantity ?? body.p_remaining ?? lot.quantity;
  return reply(null);
}

const imageFor = (recipeId: string) => {
  const url = photoUrl(recipeId);
  return url
    ? { status: "ready", image_key: recipeId, url, expires_at: FAR_FUTURE, reason: null }
    : { status: "unavailable", image_key: recipeId, url: null, expires_at: null, reason: "failed" };
};

function page(start: number) {
  const recipes = made.slice(start, start + PAGE_SIZE);
  const next = start + PAGE_SIZE;
  const more = next < made.length || has("more-error");
  return {
    session_id: "demo-session",
    recipes: recipes.map((recipe: RecipeSuggestion) => ({ ...recipe, image: imageFor(recipe.recipe_id) })),
    next_cursor: more ? String(next) : null,
    has_more: more,
    ready_count: Math.min(next, made.length),
    empty_reason: null,
    requested_dish: "meal",
  };
}

async function service(request: Request, path: string, body: Body): Promise<Response> {
  const { signal } = request;
  if (path === "/api/recipes/sessions/latest") {
    if (has("loading")) return never(signal);
    await wait(300, signal);
    return reply({ data: has("feed") ? { ...page(0), preferences: {} } : null });
  }
  if (path === "/api/recipes/sessions") {
    if (has("waiting")) return never(signal);
    await wait(recipeWaitMs, signal);
    return has("recipe-error") ? down() : reply({ data: page(0) });
  }
  if (path.endsWith("/pages")) {
    await wait(Math.min(recipeWaitMs, 4_000), signal);
    return has("more-error") ? down() : reply({ data: page(Number(body.cursor)) });
  }
  if (path.startsWith("/api/images/recipes/")) {
    await wait(300, signal);
    return reply({ data: imageFor(decodeURIComponent(path.split("/").pop()!)) });
  }
  if (path.startsWith("/api/images/foods/")) {
    return reply({ data: { status: "unavailable", image_key: path, url: null, expires_at: null, reason: "disabled" } });
  }
  await wait(400, signal);
  if (path === "/api/cook/plan") return reply({ data: cookPlan(body.ingredients) });
  if (path === "/api/cook/confirm") {
    for (const { inventory_item_id: id, confirmed_amount: used } of body.deductions) {
      const lot = liveLots().find((row) => row.food.id === id);
      if (!lot) continue;
      lot.quantity = Math.max(0, lot.quantity - used);
      if (lot.quantity === 0) lot.depleted_at = new Date().toISOString();
    }
    return reply({ data: { cook_event_id: "demo-cook" } });
  }
  return reply({ data: null });
}

function cookPlan(ingredients: RecipeSuggestion["ingredients"]) {
  const foods: Row[] = [];
  const untracked: Row[] = [];
  ingredients.forEach((ingredient, line) => {
    const lot = liveLots().find((row) => row.food.id === ingredient.inventory_item_id);
    if (!lot) {
      untracked.push({ line, name: ingredient.name, reason: ingredient.inventory_item_id ? "not_in_kitchen" : "basic" });
      return;
    }
    foods.push({
      food_id: lot.food.id, name: lot.food.name, stock_base: lot.food.stock_base, each_label: lot.food.each_label,
      whole_units_only: lot.food.whole_units_only, available: lot.quantity, draw: Math.min(ingredient.use_amount, lot.quantity),
      estimated: false, rounding_note: null,
      lines: [{ line, ingredient: ingredient.name, recipe_amount: ingredient.use_amount, recipe_unit: ingredient.unit, mode: "draw", stock_amount: ingredient.use_amount }],
    });
  });
  return { foods, untracked };
}
