import type { FoodRow } from "@/lib/foodRows";
import { dishOf, planWait, type WaitInput } from "@/lib/wait-plan";
import type { RecipeSuggestion } from "@/types/recipes";

function food(name: string, days: number | null = 20, category = "Produce"): FoodRow {
  return {
    name,
    days,
    category: { id: category, name: category, icon: null },
    urgency: days !== null && days < 0 ? "expired" : "fresh",
  } as FoodRow;
}

const kitchen = [
  food("Salmon", 3, "Meat & Seafood"),
  food("Eggs", 12, "Dairy & Eggs"),
  food("Mushrooms", 9),
  food("Tomatoes", 6),
  food("Broccoli", 5),
  food("Blueberries", 8),
];

const plan = (input: Partial<WaitInput> = {}) =>
  planWait({ preferences: {}, foods: kitchen, random: () => 0, ...input });
const texts = (input?: Partial<WaitInput>) => [
  ...new Set(plan(input).map((step) => step.text)),
];
const pans = (input?: Partial<WaitInput>) =>
  plan(input).flatMap((step) => step.pan);

describe("planWait words", () => {
  it("says the kitchen is being read when nothing was answered", () => {
    expect(texts()).toEqual([
      "Checking the foods you have",
      "This is taking longer than usual",
      "Sorry for the wait",
    ]);
  });

  it("turns the answers into one phrase", () => {
    const preferences = { meal: "Dinner", mood: "Comfort", cuisine: "Italian" };
    expect(texts({ preferences })[0]).toBe("Looking for a cozy Italian dinner");
  });

  it("leaves out answers that say nothing", () => {
    const preferences = { cuisine: "Whatever works", diet: "None", time: "<60 min" };
    expect(texts({ preferences })[0]).toBe("Checking the foods you have");
  });

  it("names a food the cook asked for, and puts it in the pan", () => {
    const [first] = plan({ preferences: { occasion: "Using up tomatoes" } });
    expect(first.text).toBe("You asked for tomatoes");
    expect(first.pan).toContain("tomato");
  });

  it("says a note is being read when it names no food", () => {
    expect(texts({ preferences: { occasion: "For the kids" } })[0]).toBe(
      "Reading your note",
    );
  });

  it("names a food to use soon", () => {
    const foods = [...kitchen, food("Spinach", 1)];
    expect(texts({ foods })[0]).toBe("Your spinach should be used soon");
  });

  it("never says an expired food should be used", () => {
    const foods = [...kitchen, food("Spinach", -1)];
    expect(texts({ foods }).join()).not.toContain("spinach");
  });

  it("never names a food to use soon that the diet leaves out", () => {
    const foods = [food("Chicken thighs", 1, "Meat & Seafood"), food("Kale", 9)];
    expect(texts({ foods, preferences: { diet: "Vegan" } }).join()).not.toContain("chicken");
  });

  it("skips a food name too long for one line", () => {
    const foods = [food("Organic triple washed baby spinach and kale mix", 1)];
    expect(texts({ foods })[0]).toBe("Checking the foods you have");
  });

  it("says so when it is trying again", () => {
    expect(plan({ again: true })[0].title).toBe("Trying that again");
  });
});

const atRisk = [
  food("Chicken thighs", 1, "Meat & Seafood"),
  food("Frozen shrimp", 1, "Meat & Seafood"),
  food("Eggs", 1, "Dairy & Eggs"),
  food("Zucchini", 1),
  food("Mushrooms", 1),
  food("Pasta", 1, "Grains & Bread"),
];

describe("planWait with a note that may rule foods out", () => {
  it.each([
    "Anything but chicken",
    "Chicken with no mushrooms",
    "My son won’t eat eggs",
    "I cannot eat eggs",
    "Egg intolerance",
    "Hold the mushrooms",
    "Leave out the pasta",
    "no zucchini, 0 eggs",
    "Gluten-free pasta night",
    "I'm vegetarian",
    "Nothing with seafood",
    "Feel free to use the eggs",
    "I dont have much time, use up the chicken",
  ])("names no food and cooks only vegetables for %j", (occasion) => {
    for (const random of [() => 0, () => 0.5, () => 0.99]) {
      const steps = planWait({ preferences: { occasion }, foods: atRisk, random });
      const said = steps.map((step) => step.text).join();
      expect(steps[0].text).toBe("Reading your note");
      expect(said).not.toMatch(/asked|chicken|shrimp|egg|zucchini|mushroom|pasta/i);
      const cooked = steps.flatMap((step) => step.pan);
      for (const art of ["chicken", "egg", "pasta", "pancake"]) {
        expect(cooked).not.toContain(art);
      }
    }
  });

  it.each(["Shrimp gives me a rash", "🚫 shrimp", "shrimp: gross"])(
    "never names the food in %j",
    (occasion) => {
      expect(
        texts({ foods: atRisk, preferences: { occasion } }).join(),
      ).not.toContain("shrimp");
    },
  );

  it("still names other foods when the note is about something else", () => {
    const preferences = { occasion: "Impress my girlfriend" };
    expect(texts({ foods: atRisk, preferences })[1]).toBe(
      "Your chicken thighs should be used soon",
    );
  });
});

describe("planWait pan", () => {
  it.each([
    "no mushrooms",
    "Tomatoes please, no mushrooms",
    "I hate mushrooms but love eggs",
    "We can't have mushrooms",
  ])("keeps out a food ruled out by %j", (occasion) => {
    expect(pans({ preferences: { occasion } })).not.toContain("mushroom");
  });

  it("holds only foods that fit the diet", () => {
    const shown = pans({ preferences: { diet: "Vegan" } });
    expect(shown).not.toContain("salmon");
    expect(shown).not.toContain("egg");
  });

  it("holds only sweet foods for dessert", () => {
    expect(new Set(pans({ preferences: { meal: "Dessert" } }))).toEqual(
      new Set(["blueberries", null]),
    );
  });

  it("changes on every toss while the kitchen allows it", () => {
    const steps = plan();
    steps.slice(1).forEach((step, index) => {
      expect(step.pan).not.toEqual(steps[index].pan);
    });
  });

  it("flips a pancake when nothing in the kitchen has a drawing", () => {
    expect(plan({ foods: [] })[0].pan).toEqual(["pancake", null, null, null]);
  });

  it("holds greens instead of a pancake when the cook has a diet", () => {
    const foods = [food("Salmon", 3, "Meat & Seafood")];
    expect(pans({ foods, preferences: { diet: "Vegan" } })).not.toContain("pancake");
  });
});

describe("dishOf", () => {
  const recipe = (...names: string[]) =>
    ({ ingredients: names.map((name) => ({ name })) }) as RecipeSuggestion;

  it("plates the recipe's main food first", () => {
    expect(dishOf(recipe("Lemons", "Olive oil", "Salmon fillets"))).toEqual([
      "salmon",
      "lemon",
      "lemon",
      "lemon",
    ]);
  });

  it("returns null when no ingredient has a drawing", () => {
    expect(dishOf(recipe("Olive oil", "Salt"))).toBeNull();
  });
});
