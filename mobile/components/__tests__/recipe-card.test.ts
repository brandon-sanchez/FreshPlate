import { foodsThatFit } from "@/components/recipe-card";

describe("foodsThatFit", () => {
  const foods = ["Avocados", "Sourdough bread", "Baby spinach"];

  it("names every food when there is room", () => {
    expect(foodsThatFit(foods, 60)).toBe("Avocados, Sourdough bread, Baby spinach");
  });

  it("counts the foods that don't fit", () => {
    expect(foodsThatFit(foods, 35)).toBe("Avocados, Sourdough bread + 1 more");
    expect(foodsThatFit(foods, 20)).toBe("Avocados + 2 more");
  });

  it("cuts a long first name short and keeps the count", () => {
    expect(foodsThatFit(["Slow-grown chicken thighs", "Basil"], 24)).toBe("Slow-grown chi… + 1 more");
  });

  it("always names the first food", () => {
    expect(foodsThatFit(foods, 0)).toBe("Avocados + 2 more");
    expect(foodsThatFit(["Salmon fillets"], 0)).toBe("Salmon fillets");
  });
});
