import { NOT_EATEN, SMALLEST_EATEN, eatersFor, formatServings, parseServings, stepServings } from "@/lib/who-ate";

describe("stepServings", () => {
  it("moves by halves and stays between 0 and 99", () => {
    expect(stepServings(1, 1)).toBe(1.5);
    expect(stepServings(0.75, -1)).toBe(0.25);
    expect(stepServings(0.25, -1)).toBe(0);
    expect(stepServings(98.75, 1)).toBe(99);
  });
});

describe("parseServings", () => {
  it.each([
    ["0.75", 0.75],
    ["0,75", 0.75],
    [".5", 0.5],
    ["2.", 2],
    ["0.755", 0.76],
    ["150", 99],
  ])("reads %p as %p", (text, servings) => {
    expect(parseServings(text, NOT_EATEN)).toBe(servings);
  });

  it.each(["0", "0.001"])("raises %p to the row's minimum", (text) => {
    expect(parseServings(text, SMALLEST_EATEN)).toBe(0.01);
    expect(parseServings(text, NOT_EATEN)).toBe(0);
  });

  it.each(["", ".", "abc", "1.2.3", "-1"])("refuses %p", (text) => {
    expect(parseServings(text, NOT_EATEN)).toBeNull();
  });
});

describe("formatServings", () => {
  it("drops trailing zeros", () => {
    expect([1, 1.5, 0.75, 2.1].map(formatServings)).toEqual(["1", "1.5", "0.75", "2.1"]);
  });
});

describe("eatersFor", () => {
  it("lists the person and the guests", () => {
    expect(eatersFor("me", 1.5, 2)).toEqual({
      members: [{ user_id: "me", servings: 1.5 }],
      guest_servings: 2,
    });
  });

  it("leaves the person out when only guests ate", () => {
    expect(eatersFor("me", 0, 3)).toEqual({ members: [], guest_servings: 3 });
  });

  it("returns null when nobody ate", () => {
    expect(eatersFor("me", 0, 0)).toBeNull();
  });
});
