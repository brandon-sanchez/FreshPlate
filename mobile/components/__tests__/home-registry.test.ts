import { HOME_CARDS, HOME_ROWS } from "@/components/home/home-registry";

jest.mock("@/components/home/expired-foods-card", () => () => null);

it("gives every row and card a unique id", () => {
  const rowIds = HOME_ROWS.map((row) => row.id);
  const cardIds = HOME_CARDS.map((card) => card.id);

  expect(new Set(rowIds).size).toBe(rowIds.length);
  expect(new Set(cardIds).size).toBe(cardIds.length);
});

it("puts every card in a registered row", () => {
  const rowIds = new Set(HOME_ROWS.map((row) => row.id));

  expect(HOME_CARDS.filter((card) => !rowIds.has(card.row))).toEqual([]);
});

it("lists the default rows in the order the spec gives", () => {
  expect(HOME_ROWS.map((row) => [row.title, row.hiddenByDefault ?? false])).toEqual([
    ["This week", false],
    ["Use it up", false],
    ["Pick up where you left off", false],
    ["Needs a look", false],
    ["Cook again", true],
  ]);
});

it("fills Use it up and Needs a look with one card each", () => {
  expect(HOME_CARDS.map((card) => [card.id, card.row])).toEqual([
    ["use_soon_foods", "use_it_up"],
    ["expired_foods", "needs_a_look"],
  ]);
});
