import {
  buildRecipeFeedSessionRequest,
  recipeFeedEndingCopy,
  recipeRequestLabel,
} from "@/lib/recipes";

describe("recipe request helpers", () => {
  it("counts the usable foods when no answers were given", () => {
    expect(recipeRequestLabel(12, {})).toBe("From your 12 foods");
    expect(recipeRequestLabel(1, {})).toBe("From your 1 food");
  });

  it("puts the cook's own words before the answers", () => {
    expect(
      recipeRequestLabel(12, { meal: "Dinner", time: "<30 min", occasion: "date night" }),
    ).toBe("date night · Dinner · Under 30 min");
  });

  it("sends the household instead of an inventory snapshot", () => {
    const preferences = { meal: "Dinner" as const };

    expect(buildRecipeFeedSessionRequest("household-1", preferences)).toEqual({
      household_id: "household-1",
      preferences,
    });
  });
});

describe("recipeFeedEndingCopy", () => {
  it("ends a feed that still shows recipes", () => {
    expect(recipeFeedEndingCopy({ kind: "showing" }).title).toBe(
      "That's all for now",
    );
  });

  it("says the cook has seen every recipe after dismissing them all", () => {
    expect(recipeFeedEndingCopy({ kind: "dismissed" })).toEqual({
      title: "You've seen them all",
      message:
        "Change your request for new ideas, or add more foods.",
    });
  });

  it.each([
    [undefined, "a protein, pasta or rice"],
    ["None", "a protein, pasta or rice"],
    ["Vegan", "beans, tofu, lentils or pasta"],
    ["Vegetarian", "eggs, beans, tofu or pasta"],
    ["Keto", "meat, fish, eggs or cheese"],
    ["Gluten-free", "a protein, rice or potatoes"],
    ["High protein", "chicken, fish, eggs, beans or tofu"],
  ])("suggests a main that fits the %s diet", (diet, suggestion) => {
    expect(recipeFeedEndingCopy({ kind: "empty", dish: "meal" }, diet)).toEqual({
      title: "Not enough for a full meal",
      message: `Add a main to build a meal around, such as ${suggestion}, or change your request.`,
    });
  });

  it.each([
    ["snack", "Not enough for a snack"],
    ["dessert", "Not enough for a dessert"],
  ] as const)("names the %s the kitchen couldn't make", (dish, title) => {
    expect(recipeFeedEndingCopy({ kind: "empty", dish }).title).toBe(title);
  });
});
