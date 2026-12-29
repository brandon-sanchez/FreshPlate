import type { RecipeSuggestion } from "@/types/recipes";
import { foodId } from "./kitchen";
import { has } from "./options";
import { HOUSEHOLD_ID, USER_ID } from "./session";

const PHOTOS: Record<string, unknown> = {
  "salmon-bowl": require("./photos/salmon-bowl.jpg"),
  "chicken-rice": require("./photos/chicken-rice.jpg"),
  "pesto-pasta": require("./photos/pesto-pasta.jpg"),
  "egg-toast": require("./photos/egg-toast.jpg"),
  "french-toast": require("./photos/french-toast.jpg"),
  "red-curry": require("./photos/red-curry.jpg"),
  risotto: require("./photos/risotto.jpg"),
  "tomato-soup": require("./photos/tomato-soup.jpg"),
  "fried-rice": require("./photos/fried-rice.jpg"),
  "roast-chicken": require("./photos/roast-chicken.jpg"),
  "chicken-skillet": require("./photos/chicken-skillet.jpg"),
  "chickpea-bowl": require("./photos/chickpea-bowl.jpg"),
};

/** The photo's address, or `null` for a recipe without one. */
export function photoUrl(recipeId: string): string | null {
  const photo = PHOTOS[recipeId] as string | { uri: string } | undefined;
  if (!photo) return null;
  return typeof photo === "string" ? photo : photo.uri;
}

type Line = [name: string, food: string | null, amount: number, unit: string, shown: string, prep?: string];
type Seed = {
  id: string;
  title: string;
  headnote: string;
  minutes: number;
  active: number;
  servings: number;
  match: number;
  expiring: string[];
  equipment: string[];
  lines: Line[];
  steps: [instruction: string, minutes: number, cue?: string][];
};

const SALT: Line = ["Salt", null, 0, "pinch", "to taste"];
const OIL: Line = ["Olive oil", null, 2, "tbsp", "2 tbsp"];

const SEEDS: Seed[] = [
  {
    id: "salmon-bowl", title: "Salmon Bowl with Green Beans and Warm Tomatoes",
    headnote: "Seared salmon over lemony rice, with tomatoes cooked just until they burst.",
    minutes: 30, active: 20, servings: 2, match: 96, expiring: ["Salmon fillets", "Cherry tomatoes"], equipment: ["Skillet", "Saucepan"],
    lines: [["Salmon", "Salmon fillets", 2, "fillet", "2 fillets", "patted dry"], ["Cherry tomatoes", "Cherry tomatoes", 200, "g", "200 g"], ["Green beans", "Green beans", 200, "g", "200 g"], ["Rice", "Jasmine rice", 150, "g", "150 g"], ["Lemon", "Lemons", 1, "lemon", "1 lemon", "halved"], OIL, SALT],
    steps: [["Cook the rice\nSimmer the rice, covered, in 300 ml of salted water.", 15, "All the water is gone"], ["Sear the salmon\nLay the fillets skin side down in a hot oiled skillet. Leave them alone, then turn once.", 8, "The flesh flakes at the thickest part"], ["Burst the tomatoes\nTip the tomatoes and beans into the same pan and squeeze over half the lemon.", 6], ["Build the bowls\nSpoon everything over the rice and finish with the rest of the lemon.", 1]],
  },
  {
    id: "chicken-skillet", title: "Chicken and Tomato Skillet with Basil",
    headnote: "One pan, crisp chicken and a quick sauce that asks for bread.",
    minutes: 35, active: 15, servings: 4, match: 94, expiring: ["Chicken thighs", "Basil"], equipment: ["Large skillet"],
    lines: [["Chicken thighs", "Chicken thighs", 600, "g", "600 g", "cut in chunks"], ["Chopped tomatoes", "Chopped tomatoes", 1, "can", "1 can"], ["Basil", "Basil", 1, "bunch", "1 bunch", "torn"], ["Garlic", "Garlic", 0.3, "head", "3 cloves", "sliced"], ["Onion", "Yellow onions", 1, "onion", "1 onion", "diced"], ["Parmesan", "Parmesan", 30, "g", "30 g", "shaved"], OIL, SALT],
    steps: [["Brown the chicken\nCook the chicken in one layer in a hot oiled skillet.", 10, "Deep gold on two sides"], ["Soften the onion\nAdd the onion and garlic and stir.", 6], ["Simmer\nPour in the tomatoes and cook until thick.", 15, "A spoon leaves a trail"], ["Finish\nFold in the basil and top with Parmesan.", 1]],
  },
  {
    id: "pesto-pasta", title: "Pesto Farfalle with Spinach",
    headnote: "The spinach wilts in the heat of the pasta, so there is one pot to wash.",
    minutes: 18, active: 10, servings: 3, match: 98, expiring: ["Baby spinach", "Cherry tomatoes"], equipment: ["Pot"],
    lines: [["Farfalle", "Farfalle", 300, "g", "300 g"], ["Pesto", "Pesto", 90, "g", "6 tbsp"], ["Spinach", "Baby spinach", 100, "g", "4 handfuls"], ["Cherry tomatoes", "Cherry tomatoes", 150, "g", "150 g", "halved"], SALT],
    steps: [["Boil the pasta\nCook the farfalle in salted water. Keep a mug of the water.", 11], ["Toss\nDrain, then stir in the spinach, pesto and a splash of the water.", 2, "The spinach has just wilted"], ["Add the tomatoes\nFold in the tomatoes and serve.", 1]],
  },
  {
    id: "tomato-soup", title: "Roasted Tomato Soup with Yogurt",
    headnote: "Canned tomatoes taste fresher after half an hour in a hot oven.",
    minutes: 45, active: 10, servings: 4, match: 91, expiring: ["Greek yogurt"], equipment: ["Sheet pan", "Blender"],
    lines: [["Chopped tomatoes", "Chopped tomatoes", 2, "can", "2 cans"], ["Onion", "Yellow onions", 1, "onion", "1 onion", "quartered"], ["Garlic", "Garlic", 0.4, "head", "4 cloves"], ["Greek yogurt", "Greek yogurt", 80, "g", "4 spoonfuls"], ["Basil", "Basil", 0.5, "bunch", "a few leaves"], OIL, SALT],
    steps: [["Roast\nSpread the tomatoes, onion and garlic on a sheet pan and roast at 220 C.", 30, "The edges are dark"], ["Blend\nBlend with 400 ml of hot water until smooth.", 3], ["Serve\nTop with yogurt and basil.", 1]],
  },
  {
    id: "egg-toast", title: "Soft Eggs and Avocado on Sourdough",
    headnote: "Breakfast that holds up as dinner.",
    minutes: 12, active: 12, servings: 2, match: 97, expiring: ["Avocados", "Sourdough bread", "Baby spinach"], equipment: ["Small pot"],
    lines: [["Eggs", "Eggs", 4, "egg", "4 eggs"], ["Avocado", "Avocados", 1, "avocado", "1 avocado", "sliced"], ["Sourdough", "Sourdough bread", 2, "slice", "2 slices"], ["Spinach", "Baby spinach", 40, "g", "2 handfuls"], SALT],
    steps: [["Boil the eggs\nLower the eggs into boiling water, then cool them under the tap.", 7], ["Toast\nToast the bread.", 3], ["Stack\nLayer spinach, avocado and halved eggs. Season well.", 2]],
  },
  {
    id: "red-curry", title: "Red Curry with Potatoes and Peas",
    headnote: "Coconut milk does most of the work.",
    minutes: 40, active: 15, servings: 4, match: 92, expiring: ["Basil"], equipment: ["Deep pan"],
    lines: [["Potatoes", "Potatoes", 500, "g", "500 g", "cubed"], ["Coconut milk", "Coconut milk", 1, "can", "1 can"], ["Red curry paste", "Red curry paste", 45, "g", "3 tbsp"], ["Peas", "Peas", 150, "g", "150 g"], ["Rice", "Jasmine rice", 250, "g", "250 g"], ["Basil", "Basil", 0.5, "bunch", "a handful"]],
    steps: [["Fry the paste\nStir the curry paste in a hot pan.", 2, "It smells toasted"], ["Simmer\nAdd the coconut milk and potatoes and cook gently.", 22, "A knife slides into a potato"], ["Finish\nStir in the peas and basil. Serve over rice.", 3]],
  },
  {
    id: "risotto", title: "Mushroom Risotto",
    headnote: "Slow stirring, five ingredients.",
    minutes: 38, active: 35, servings: 3, match: 89, expiring: ["Mushrooms"], equipment: ["Wide pan"],
    lines: [["Mushrooms", "Mushrooms", 180, "g", "180 g", "sliced"], ["Rice", "Jasmine rice", 240, "g", "240 g"], ["Onion", "Yellow onions", 1, "onion", "1 onion", "finely diced"], ["Parmesan", "Parmesan", 60, "g", "60 g", "grated"], OIL, SALT],
    steps: [["Brown the mushrooms\nFry until gold, then set aside.", 8], ["Toast the rice\nSoften the onion, add the rice and stir.", 5], ["Stir\nAdd hot water a ladle at a time.", 22, "Loose, not stiff"], ["Finish\nBeat in the Parmesan and mushrooms.", 2]],
  },
  {
    id: "fried-rice", title: "Carrot and Egg Fried Rice",
    headnote: "Best with rice from yesterday.",
    minutes: 20, active: 15, servings: 2, match: 95, expiring: ["Leftover roast chicken"], equipment: ["Wok or skillet"],
    lines: [["Rice", "Jasmine rice", 200, "g", "200 g"], ["Carrots", "Carrots", 2, "carrot", "2 carrots", "diced"], ["Eggs", "Eggs", 2, "egg", "2 eggs", "beaten"], ["Roast chicken", "Leftover roast chicken", 150, "g", "150 g", "shredded"], ["Peas", "Peas", 80, "g", "80 g"], OIL],
    steps: [["Fry the carrots\nCook over high heat.", 4], ["Add the rice\nPress it flat and leave it alone.", 5, "Crisp underneath"], ["Scramble in the eggs\nPush the rice aside, add the eggs, then mix with the chicken and peas.", 4]],
  },
  {
    id: "chicken-rice", title: "Lemon Chicken Rice",
    headnote: "Everything cooks in the same pan as the rice.",
    minutes: 42, active: 12, servings: 4, match: 93, expiring: ["Chicken thighs"], equipment: ["Lidded skillet"],
    lines: [["Chicken thighs", "Chicken thighs", 500, "g", "500 g"], ["Rice", "Jasmine rice", 300, "g", "300 g"], ["Lemons", "Lemons", 2, "lemon", "2 lemons"], ["Garlic", "Garlic", 0.3, "head", "3 cloves"], OIL, SALT],
    steps: [["Brown the chicken\nCook in oil until gold.", 10], ["Add rice and water\nPour in 600 ml of water, cover and leave.", 20], ["Rest\nTurn off the heat and squeeze over the lemon.", 8]],
  },
  {
    id: "chickpea-bowl", title: "Chickpea Bowl with Peas and Yogurt",
    headnote: "Cold yogurt, warm chickpeas.",
    minutes: 15, active: 15, servings: 2, match: 96, expiring: ["Greek yogurt", "Baby spinach"], equipment: ["Skillet"],
    lines: [["Chickpeas", "Chickpeas", 1, "can", "1 can", "drained"], ["Peas", "Peas", 120, "g", "120 g"], ["Greek yogurt", "Greek yogurt", 150, "g", "150 g"], ["Spinach", "Baby spinach", 60, "g", "2 handfuls"], OIL, SALT],
    steps: [["Crisp the chickpeas\nFry until they pop.", 8], ["Warm the peas\nAdd the peas for a minute.", 1], ["Serve\nSpoon over yogurt and spinach.", 1]],
  },
  {
    id: "roast-chicken", title: "Skillet Roast Chicken with Potatoes",
    headnote: "The potatoes fry in the drippings.",
    minutes: 75, active: 15, servings: 4, match: 88, expiring: ["Chicken thighs"], equipment: ["Cast-iron skillet"],
    lines: [["Chicken thighs", "Chicken thighs", 600, "g", "600 g"], ["Potatoes", "Potatoes", 700, "g", "700 g"], ["Lemon", "Lemons", 1, "lemon", "1 lemon"], ["Garlic", "Garlic", 0.5, "head", "5 cloves"], OIL, SALT],
    steps: [["Heat the oven\nSet it to 220 C with the skillet inside.", 15], ["Roast\nAdd everything and roast.", 50, "Juices run clear"], ["Rest\nLeave the chicken alone before serving.", 10]],
  },
  {
    id: "french-toast", title: "French Toast with Honey",
    headnote: "For bread that is a day past its best.",
    minutes: 15, active: 15, servings: 2, match: 97, expiring: ["Sourdough bread", "Whole milk"], equipment: ["Skillet"],
    lines: [["Sourdough", "Sourdough bread", 4, "slice", "4 slices"], ["Eggs", "Eggs", 2, "egg", "2 eggs"], ["Milk", "Whole milk", 150, "ml", "150 ml"], ["Honey", "Honey", 30, "g", "2 tbsp"]],
    steps: [["Soak\nBeat the eggs and milk and soak the bread.", 4], ["Fry\nCook until gold on both sides.", 8], ["Serve\nPour over the honey.", 1]],
  },
];

const LONG_TITLE = "Slow-Braised Chicken Thighs with Caramelized Onions, Blistered Cherry Tomatoes and Garlicky Yogurt on Toasted Sourdough";

function toRecipe(seed: Seed): RecipeSuggestion {
  return {
    recipe_id: seed.id,
    title: seed.title,
    headnote: seed.headnote,
    cook_time_minutes: seed.minutes,
    total_minutes: seed.minutes,
    active_minutes: seed.active,
    servings: seed.servings,
    equipment: seed.equipment,
    match_percent: seed.match,
    saves_expiring: seed.expiring,
    ingredients: seed.lines.map(([name, food, amount, unit, shown, prep]) => ({
      name, inventory_item_id: food ? foodId(food) : null, use_amount: amount, unit, prep: prep ?? null, display_amount: shown,
    })),
    steps: seed.steps.map(([instruction, minutes, cue]) => ({ instruction, minutes, doneness_cue: cue ?? null, phase: null, why: null, uses: [] })),
  };
}

const all = SEEDS.map(toRecipe);
if (has("long")) {
  all[0].title = LONG_TITLE;
  all[0].recipe_id = "no-photo";
  all[0].saves_expiring = ["Organic free-range slow-grown skinless boneless chicken thighs", ...all[0].saves_expiring];
  all[11].title = LONG_TITLE;
}

/** The recipes a request makes, in the order they arrive. */
export const made = has("few") ? all.slice(4, 5) : all.slice(0, 10);

/** The household cookbook. */
export const saved = (has("empty") ? [] : [all[11], all[9], all[10]]).map((recipe, index) => ({
  id: `saved-${recipe.recipe_id}`,
  household_id: HOUSEHOLD_ID,
  recipe_id: recipe.recipe_id,
  recipe,
  saved_by: USER_ID,
  created_at: new Date(Date.now() - (index + 1) * 86_400_000).toISOString(),
}));
