import { isNamedIn, mentionOf, panFood } from "@/lib/pan-foods";

describe("panFood", () => {
  it.each([
    ["Organic Baby Spinach", "Produce", "greens"],
    ["Cherry Tomatoes", "Produce", "tomato"],
    ["Large eggs", "Dairy & Eggs", "egg"],
    ["Blueberries", "Produce", "blueberries"],
    ["Egg noodles", "Grains & Bread", "pasta"],
    ["Green beans", "Produce", "greens"],
    ["Boneless Chicken Thighs", "Meat & Seafood", "chicken"],
  ])("draws %s by its name", (name, category, art) => {
    expect(panFood(name, category)?.art).toBe(art);
  });

  it("doesn't match a name inside another word", () => {
    expect(panFood("Eggplant", null)).toBeNull();
    expect(panFood("Hamburger buns", null)).toBeNull();
  });

  it("falls back to the food's category", () => {
    expect(panFood("Bok choy", "Produce")?.art).toBe("greens");
  });

  it.each(["Chicken broth", "Tomato sauce", "Oat milk", "Peanut butter", "Black pepper"])(
    "shows nothing for %s",
    (name) => {
      expect(panFood(name, "Condiments")).toBeNull();
    },
  );

  it("shows nothing for a category without a drawing", () => {
    expect(panFood("Sparkling water", "Beverages")).toBeNull();
  });

  it("leaves out foods that break the diet answer", () => {
    expect(panFood("Salmon", "Meat & Seafood", "Vegan")).toBeNull();
    expect(panFood("Tofu", "Produce", "Vegan")?.art).toBe("tofu");
    expect(panFood("Penne pasta", "Grains & Bread", "Gluten-free")).toBeNull();
    expect(panFood("Egg noodles", "Grains & Bread", "Vegan")).toBeNull();
    expect(panFood("Salmon", "Meat & Seafood", "High protein")?.art).toBe("salmon");
  });
});

describe("mentionOf", () => {
  it("returns the word as the cook typed it", () => {
    expect(mentionOf("tomato", "Using up Tomatoes")).toBe("Tomatoes");
  });

  it("reads meat and dairy as every food of that kind", () => {
    expect(mentionOf("steak", "no meat tonight")).toBe("meat");
    expect(mentionOf("cheese", "dairy free please")).toBe("dairy");
    expect(mentionOf("egg", "dairy free please")).toBeNull();
  });
});

describe("isNamedIn", () => {
  it.each([
    ["Frozen shrimp", "no shrimp please", true],
    ["Apples", "allergic to apple", true],
    ["Tomatoes", "one tomato", true],
    ["Cranberries", "a cranberry", true],
    ["Apples", "pineapple pizza", false],
  ])("reads %s in %j as %s", (name, note, named) => {
    expect(isNamedIn(name, note)).toBe(named);
  });
});
