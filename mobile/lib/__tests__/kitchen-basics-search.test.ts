import type { KitchenBasicsList } from "@/lib/kitchen-basics";
import { guessGroup, orderForPictures, resolveName, searchBasics } from "@/lib/kitchen-basics-search";

function group(id: string, name: string, items: string[] = []) {
  return { id, name, basics: items.map((item) => ({ id: item, name: item, onHand: false })) };
}

const LIST: KitchenBasicsList = [
  group("e", "Everyday spices", ["Cumin", "Red pepper flakes", "Grandma's rub"]),
  group("h", "Dried herbs", ["Oregano", "Thyme"]),
  group("c", "Sauces and staples", ["Soy sauce"]),
];

const names = (query: string) => searchBasics(LIST, query).suggestions.map((s) => s.name);

describe("searchBasics", () => {
  it("finds a listed item by part of its name, names that start with it first", () => {
    expect(names("pepper")).toEqual(
      expect.arrayContaining(["Red pepper flakes", "Black pepper", "White pepper"]),
    );
    expect(names("or")[0]).toBe("Oregano");
  });

  it("lists the more common of two equal matches first", () => {
    expect(names("car")).toEqual(["Cardamom", "Caraway seeds"]);
  });

  it("finds an item by its other name, and says which", () => {
    expect(searchBasics(LIST, "chili flakes")).toEqual({
      exact: "Red pepper flakes",
      suggestions: [
        { name: "Red pepper flakes", alias: "chili flakes" },
        { name: "Gochugaru", alias: "korean chili flakes" },
      ],
      isTypoMatch: false,
    });
  });

  it("offers the nearest item for a typo without treating it as the same name", () => {
    expect(searchBasics(LIST, "cummin")).toEqual({
      exact: null,
      suggestions: [{ name: "Cumin", alias: null }],
      isTypoMatch: true,
    });
  });

  it("finds the household's own items", () => {
    expect(searchBasics(LIST, "grandma’s RUB").exact).toBe("Grandma's rub");
  });

  it("suggests a name that differs only in punctuation without treating it as the same", () => {
    expect(searchBasics(LIST, "grandma s rub")).toEqual({
      exact: null,
      suggestions: [{ name: "Grandma's rub", alias: null }],
      isTypoMatch: false,
    });
  });

  it("tells apart words that differ only in their vowel signs", () => {
    const hindi = [group("e", "Oils", ["तेल", "तिल"])];
    expect(searchBasics(hindi, "तिल")).toMatchObject({
      exact: "तिल",
      suggestions: [{ name: "तिल", alias: null }],
    });
  });

  it.each([
    ["chili flakes", "red pepper flakes"],
    ["jeera", "CUMIN"],
  ])("finds %s when the household wrote %s", (typed, listed) => {
    expect(searchBasics([group("e", "Everyday spices", [listed])], typed).exact).toBe(listed);
  });

  it.each([
    ["bay leaf", "Bay leaves"],
    ["worcestershire sauce", "Worcestershire"],
    ["crushed red pepper", "Red pepper flakes"],
    ["red chili flakes", "Red pepper flakes"],
  ])("knows %s as another name for %s", (typed, name) => {
    expect(searchBasics(LIST, typed)).toMatchObject({
      exact: name,
      suggestions: expect.arrayContaining([{ name, alias: typed }]),
    });
  });

  it("prefers the household's own name over another item's other name", () => {
    const renamed = [group("e", "Everyday spices", ["Chili flakes"])];
    expect(searchBasics(renamed, "chili flakes").exact).toBe("Chili flakes");
  });

  it.each(["", "  ", "'"])("suggests nothing for %j", (query) => {
    expect(searchBasics(LIST, query)).toEqual({ exact: null, suggestions: [], isTypoMatch: false });
  });

  it("suggests nothing for a name it doesn't know", () => {
    expect(names("zzzzzz")).toEqual([]);
  });
});

describe("resolveName", () => {
  it("uses the real item for another name, and tidies a name it doesn't know", () => {
    expect(resolveName(LIST, "chili flakes")).toBe("Red pepper flakes");
    expect(resolveName(LIST, " secret  blend ")).toBe("Secret blend");
  });

  it("keeps a near typo as typed, because it may be a different item", () => {
    expect(resolveName(LIST, "cummin")).toBe("Cummin");
  });
});

describe("orderForPictures", () => {
  const ticked = (id: string, name: string, items: string[]) => ({
    ...group(id, name, items),
    basics: group(id, name, items).basics.map((b) => ({ ...b, onHand: b.name !== "Thyme" })),
  });
  const list = [
    ticked("b", "Always on hand", ["Salt", "Water"]),
    ticked("h", "Dried herbs", ["Oregano", "Thyme", "Sage"]),
  ];
  const order = (recent: string[]) => orderForPictures(list, recent).map((b) => b.name);

  it("shows only ticked items, with what every kitchen has last", () => {
    expect(order([])).toEqual(["Sage", "Oregano", "Water", "Salt"]);
  });

  it("puts what was just ticked first", () => {
    expect(order(["Salt", "Oregano"])).toEqual(["Salt", "Oregano", "Sage", "Water"]);
  });
});

describe("guessGroup", () => {
  it.each([
    ["Sage", "h"],
    ["Fish sauce", "c"],
    ["Sumac", "e"],
    ["Chive blend", "h"],
    ["Black bean paste", "c"],
  ])("suggests a group for %s", (name, id) => {
    expect(guessGroup(LIST, name)).toBe(id);
  });

  it("follows a renamed group by what is in it", () => {
    const renamed = [LIST[0], { ...LIST[1], name: "Green stuff" }];
    expect(guessGroup(renamed, "Sage")).toBe("h");
  });

  it("falls back to the first group, and to none without groups", () => {
    expect(guessGroup(LIST, "Cardamom")).toBe("e");
    expect(guessGroup([], "Cardamom")).toBeNull();
  });
});
