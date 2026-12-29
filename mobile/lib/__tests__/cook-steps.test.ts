import { formatTimer, readCookSteps } from "@/lib/cook-steps";
import type { RecipeSuggestion } from "@/types/recipes";

const base: RecipeSuggestion = {
  recipe_id: "r1",
  title: "Garlic rice",
  cook_time_minutes: 25,
  servings: 2,
  ingredients: [
    { name: "Rice", inventory_item_id: "rice", use_amount: 1, unit: "cup", display_amount: "1 cup" },
    { name: "Garlic", inventory_item_id: "garlic", use_amount: 3, unit: "clove", prep: "  minced " },
    { name: "Lemons", inventory_item_id: "lemon", use_amount: 1, unit: "each" },
    { name: "Garlic oil", inventory_item_id: "garlic", use_amount: 15, unit: "ml", prep: " " },
    { name: "Salt", inventory_item_id: null, use_amount: 1, unit: "pinch" },
  ],
  steps: [],
  match_percent: 80,
  saves_expiring: [],
};

it("maps a structured step to its heading, body, cue and timer length", () => {
  const [step] = readCookSteps({
    ...base,
    steps: [
      {
        phase: " Rice ",
        instruction: "Simmer the rice\nCover and cook on low.",
        why: " Steam finishes the grains. ",
        doneness_cue: "  Water is absorbed.  ",
        minutes: 18,
        uses: [],
      },
    ],
  });
  expect(step).toEqual({
    phase: "Rice",
    heading: "Simmer the rice",
    body: "Cover and cook on low.",
    why: "Steam finishes the grains.",
    donenessCue: "Water is absorbed.",
    minutes: 18,
    uses: [],
  });
});

it("treats a one-line instruction as body and blank fields as missing", () => {
  const [step] = readCookSteps({
    ...base,
    steps: [{ instruction: "  Rest the rice.  ", doneness_cue: "   ", phase: "", why: null }],
  });
  expect(step).toEqual({
    phase: null,
    heading: null,
    body: "Rest the rice.",
    why: null,
    donenessCue: null,
    minutes: null,
    uses: [],
  });
});

it.each([0, -5, null, undefined])("leaves a step with %p minutes untimed", (minutes) => {
  const [step] = readCookSteps({ ...base, steps: [{ instruction: "Stir", minutes }] });
  expect(step.minutes).toBeNull();
});

it("lists the ingredients a step uses in the step's order, each once", () => {
  const [step] = readCookSteps({
    ...base,
    steps: [{ instruction: "Fry\nFry garlic, add rice.", uses: ["garlic", "unknown", "rice", "garlic"] }],
  });
  expect(step.uses).toEqual([
    { name: "Garlic", amount: "3 cloves", prep: "minced" },
    { name: "Garlic oil", amount: "15 ml", prep: null },
    { name: "Rice", amount: "1 cup", prep: null },
  ]);
});

it("names a single whole food in the singular", () => {
  const [step] = readCookSteps({ ...base, steps: [{ instruction: "Squeeze", uses: ["lemon"] }] });
  expect(step.uses).toEqual([{ name: "Lemon", amount: "1", prep: null }]);
});

it("reads string-step recipes without headings or ingredients", () => {
  const steps = readCookSteps({ ...base, steps: ["Step 1: Boil water", "Add rice\nand stir"] });
  expect(steps.map(({ heading, body, uses }) => ({ heading, body, uses }))).toEqual([
    { heading: null, body: "Boil water", uses: [] },
    { heading: "Add rice", body: "and stir", uses: [] },
  ]);
});

it.each([
  [0, "0:00"],
  [-1500, "0:00"],
  [1, "0:01"],
  [59_000, "0:59"],
  [59_001, "1:00"],
  [5 * 60_000, "5:00"],
  [59 * 60_000 + 59_000, "59:59"],
  [60 * 60_000, "1:00:00"],
  [62 * 60_000 + 5_000, "1:02:05"],
])("formats %p ms as %p", (ms, expected) => {
  expect(formatTimer(ms)).toBe(expected);
});
