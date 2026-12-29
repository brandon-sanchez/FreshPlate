import { has } from "./options";
import { HOUSEHOLD_ID, USER_ID } from "./session";

const DAY = 86_400_000;
const pad = (value: number) => String(value).padStart(2, "0");

function day(offset: number): string {
  const date = new Date(Date.now() + offset * DAY);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const uuid = (kind: number, index: number) =>
  `${kind}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

type Shelf = [days: number | null, fridge: number | null, freezer: number | null, pantry: number | null, icon: string];
const SHELVES: Record<string, Shelf> = {
  Produce: [7, 7, 240, 7, "leaf"],
  "Dairy & Eggs": [14, 14, 30, null, "tint"],
  "Meat & Seafood": [5, 2, 120, null, "cutlery"],
  Frozen: [90, 2, 240, null, "snowflake-o"],
  "Grains & Bread": [7, 7, 90, 14, "square"],
  "Canned Goods": [365, 4, null, 1095, "archive"],
  Condiments: [180, 180, null, 365, "eyedropper"],
  Snacks: [30, null, null, 60, "star-o"],
  Beverages: [14, 7, null, 365, "coffee"],
  Leftovers: [3, 4, 90, null, "inbox"],
  Other: [14, 7, 90, 30, "question-circle-o"],
};

/** The food categories, as the database seeds them. */
export const categories = Object.entries(SHELVES).map(([name, shelf], index) => ({
  id: uuid(3, index + 1),
  name,
  default_shelf_life_days: shelf[0],
  fridge_days: shelf[1],
  freezer_days: shelf[2],
  pantry_days: shelf[3],
  icon: shelf[4],
}));

type Place = "fridge" | "freezer" | "pantry";
type FoodSeed = [name: string, category: string, amount: number, unit: string, place: Place, days: number | null, full?: number];

const FOODS: FoodSeed[] = [
  ["Baby spinach", "Produce", 140, "g", "fridge", 1, 200],
  ["Chicken thighs", "Meat & Seafood", 620, "g", "fridge", 1],
  ["Salmon fillets", "Meat & Seafood", 2, "fillet", "fridge", 0],
  ["Cherry tomatoes", "Produce", 260, "g", "fridge", 3, 400],
  ["Greek yogurt", "Dairy & Eggs", 350, "g", "fridge", 4, 500],
  ["Mushrooms", "Produce", 180, "g", "fridge", 2],
  ["Basil", "Produce", 1, "bunch", "fridge", 2],
  ["Eggs", "Dairy & Eggs", 7, "egg", "fridge", 12, 12],
  ["Whole milk", "Dairy & Eggs", 900, "ml", "fridge", 5, 1890],
  ["Parmesan", "Dairy & Eggs", 120, "g", "fridge", 26],
  ["Carrots", "Produce", 5, "carrot", "fridge", 14],
  ["Avocados", "Produce", 2, "avocado", "fridge", 2],
  ["Lemons", "Produce", 3, "lemon", "fridge", 11],
  ["Leftover roast chicken", "Leftovers", 240, "g", "fridge", 2],
  ["Cooked lentils", "Leftovers", 300, "g", "fridge", -1],
  ["Pesto", "Condiments", 130, "g", "fridge", 9, 190],
  ["Red curry paste", "Condiments", 90, "g", "fridge", 88],
  ["Green beans", "Frozen", 450, "g", "freezer", 120],
  ["Peas", "Frozen", 700, "g", "freezer", 160],
  ["Sourdough bread", "Grains & Bread", 6, "slice", "pantry", 2],
  ["Jasmine rice", "Grains & Bread", 1400, "g", "pantry", 210],
  ["Farfalle", "Grains & Bread", 500, "g", "pantry", 300],
  ["Chickpeas", "Canned Goods", 3, "can", "pantry", 420],
  ["Chopped tomatoes", "Canned Goods", 4, "can", "pantry", 380],
  ["Coconut milk", "Canned Goods", 2, "can", "pantry", 240],
  ["Potatoes", "Produce", 900, "g", "pantry", 8],
  ["Yellow onions", "Produce", 4, "onion", "pantry", 15],
  ["Garlic", "Produce", 2, "head", "pantry", 20],
  ["Honey", "Condiments", 340, "g", "pantry", null],
];

const LONG_FOODS: FoodSeed[] = [
  ["Organic free-range slow-grown skinless boneless chicken thighs from the Saturday market", "Meat & Seafood", 1234.5, "g", "fridge", 0],
  ["Donaudampfschifffahrtselektrizitätenhauptbetriebswerk sauerkraut", "Condiments", 1, "jar", "fridge", 3],
  ["Grandma's leftover butternut squash, sage and brown butter lasagne", "Leftovers", 3, "slice", "fridge", 1],
];

const base = (unit: string) => (unit === "g" || unit === "ml" ? unit : "each");

function build() {
  if (has("empty")) return [];
  let seeds = FOODS;
  if (has("few")) seeds = [FOODS[7]];
  if (has("long")) seeds = [...LONG_FOODS, ...FOODS];
  if (has("many")) {
    seeds = Array.from({ length: 120 }, (_, index): FoodSeed => {
      const [name, ...rest] = FOODS[index % FOODS.length];
      return [index < FOODS.length ? name : `${name} ${Math.floor(index / FOODS.length) + 1}`, ...rest];
    });
  }
  return seeds.map(([name, category, amount, unit, place, days, full], index) => {
    const created = new Date(Date.now() - (index + 1) * 5 * 3_600_000).toISOString();
    const found = categories.find((entry) => entry.name === category)!;
    const stockBase = base(unit);
    return {
      id: uuid(5, index + 1),
      household_id: HOUSEHOLD_ID,
      quantity: amount,
      initial_quantity: full ?? null,
      is_estimate: false,
      expiration_date: days === null ? null : day(days),
      storage_location: place,
      notes: null,
      added_by: USER_ID,
      opened_at: null,
      created_at: created,
      updated_at: created,
      depleted_at: null as string | null,
      package_size: null,
      package_label: null,
      food: {
        id: uuid(4, index + 1),
        name,
        stock_base: stockBase,
        each_label: stockBase === "each" ? unit : null,
        whole_units_only: ["egg", "can", "fillet"].includes(unit),
        category: { id: found.id, name: found.name, icon: found.icon },
      },
    };
  });
}

/** Every batch of food, including ones used up since the page opened. */
export const lots = build();
/** One batch of food. */
export type Lot = (typeof lots)[number];
/** The batches that aren't used up. */
export const liveLots = () => lots.filter((lot) => lot.depleted_at === null);
/** The id of the food called `name`, or `null`. */
export const foodId = (name: string): string | null =>
  lots.find((lot) => lot.food.name === name)?.food.id ?? null;
