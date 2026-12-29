import chickenSkillet from "./photos/chicken-skillet.jpg";
import chickpeaBowl from "./photos/chickpea-bowl.jpg";
import eggToast from "./photos/egg-toast.jpg";
import frenchToast from "./photos/french-toast.jpg";
import friedRice from "./photos/fried-rice.jpg";
import pestoPasta from "./photos/pesto-pasta.jpg";
import salmonBowl from "./photos/salmon-bowl.jpg";
import tomatoSoup from "./photos/tomato-soup.jpg";

export type FoodId = "salmon" | "chicken" | "spinach" | "tomatoes" | "bread" | "yogurt" | "eggs" | "rice" | "pasta" | "chickpeas";
export type Food = { id: FoodId; name: string; daysLeft: number };
export type Recipe = { id: string; title: string; minutes: number; needs: FoodId[]; photo: string };

/** The sample fridge, soonest to expire first. */
export const foods: Food[] = [
  { id: "salmon", name: "Salmon", daysLeft: 0 },
  { id: "spinach", name: "Spinach", daysLeft: 1 },
  { id: "chicken", name: "Chicken thighs", daysLeft: 1 },
  { id: "bread", name: "Sourdough", daysLeft: 2 },
  { id: "tomatoes", name: "Tomatoes", daysLeft: 3 },
  { id: "yogurt", name: "Greek yogurt", daysLeft: 4 },
  { id: "eggs", name: "Eggs", daysLeft: 12 },
  { id: "rice", name: "Rice", daysLeft: 210 },
  { id: "pasta", name: "Pasta", daysLeft: 300 },
  { id: "chickpeas", name: "Chickpeas", daysLeft: 420 },
];

const recipes: Recipe[] = [
  { id: "salmon-bowl", title: "Salmon Bowl with Warm Tomatoes", minutes: 30, needs: ["salmon", "tomatoes", "rice"], photo: salmonBowl },
  { id: "chicken-skillet", title: "Chicken and Tomato Skillet", minutes: 35, needs: ["chicken", "tomatoes"], photo: chickenSkillet },
  { id: "pesto-pasta", title: "Pasta with Spinach and Tomatoes", minutes: 18, needs: ["pasta", "spinach", "tomatoes"], photo: pestoPasta },
  { id: "egg-toast", title: "Soft Eggs on Sourdough", minutes: 12, needs: ["eggs", "bread", "spinach"], photo: eggToast },
  { id: "french-toast", title: "French Toast", minutes: 15, needs: ["bread", "eggs"], photo: frenchToast },
  { id: "chickpea-bowl", title: "Chickpea Bowl with Yogurt", minutes: 15, needs: ["chickpeas", "yogurt", "spinach"], photo: chickpeaBowl },
  { id: "tomato-soup", title: "Roasted Tomato Soup", minutes: 45, needs: ["tomatoes", "yogurt"], photo: tomatoSoup },
  { id: "fried-rice", title: "Egg Fried Rice", minutes: 20, needs: ["rice", "eggs"], photo: friedRice },
];

const daysLeft = (id: FoodId) => foods.find((food) => food.id === id)!.daysLeft;
const soonest = (recipe: Recipe) => Math.min(...recipe.needs.map(daysLeft));

/** What the picked foods can make. */
export type Meals = {
  /** Meals with every food picked, soonest to expire first. */
  ready: Recipe[];
  /** Meals one food short, with the food to add. Needs two or more picks. */
  almost: { recipe: Recipe; missing: Food }[];
};

/** Returns the meals for the picked foods. */
export function mealsFor(picked: ReadonlySet<FoodId>): Meals {
  const bySoonest = (a: Recipe, b: Recipe) => soonest(a) - soonest(b) || a.minutes - b.minutes;
  const short = (recipe: Recipe) => recipe.needs.filter((id) => !picked.has(id));
  const sorted = [...recipes].sort(bySoonest);
  return {
    ready: sorted.filter((recipe) => short(recipe).length === 0),
    almost: picked.size < 2 ? [] : sorted.filter((recipe) => short(recipe).length === 1)
      .map((recipe) => ({ recipe, missing: foods.find((food) => food.id === short(recipe)[0])! })),
  };
}

/** The foods in `recipe` that expire within five days, soonest first. */
export function usesUp(recipe: Recipe): Food[] {
  return foods.filter((food) => food.daysLeft <= 5 && recipe.needs.includes(food.id));
}
