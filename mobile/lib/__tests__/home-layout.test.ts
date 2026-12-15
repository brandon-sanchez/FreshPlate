import {
  defaultHomeLayout,
  resolveHomeLayout,
  toSavedHomeLayout,
  visibleHomeRows,
  type HomeCardSpec,
  type HomeRowSpec,
} from "@/lib/home-layout";

const ROWS: HomeRowSpec[] = [
  { id: "stats" },
  { id: "use_up" },
  { id: "later", hiddenByDefault: true },
];

const CARDS: HomeCardSpec[] = [
  { id: "meals", row: "stats" },
  { id: "used", row: "stats" },
  { id: "streak", row: "stats", hiddenByDefault: true },
  { id: "foods", row: "use_up" },
  { id: "again", row: "later" },
];

function shape(saved: unknown) {
  return resolveHomeLayout(ROWS, CARDS, saved).map((r) => ({
    id: r.row.id,
    hidden: r.hidden,
    cards: r.cards.map((c) => `${c.card.id}${c.hidden ? " (hidden)" : ""}`),
  }));
}

describe("resolveHomeLayout", () => {
  it("lays out a new user's Home from the registry order and defaults", () => {
    expect(shape(null)).toEqual([
      { id: "stats", hidden: false, cards: ["meals", "used", "streak (hidden)"] },
      { id: "use_up", hidden: false, cards: ["foods"] },
      { id: "later", hidden: true, cards: ["again"] },
    ]);
  });

  it("follows the saved row order, card order and hidden flags", () => {
    const saved = [
      { id: "use_up", hidden: true, cards: [{ id: "foods", hidden: false }] },
      { id: "later", hidden: false, cards: [{ id: "again", hidden: false }] },
      {
        id: "stats",
        hidden: false,
        cards: [
          { id: "streak", hidden: false },
          { id: "used", hidden: true },
          { id: "meals", hidden: false },
        ],
      },
    ];

    expect(shape(saved)).toEqual([
      { id: "use_up", hidden: true, cards: ["foods"] },
      { id: "later", hidden: false, cards: ["again"] },
      { id: "stats", hidden: false, cards: ["streak", "used (hidden)", "meals"] },
    ]);
  });

  it("adds rows and cards the saved layout predates with their defaults", () => {
    const saved = [{ id: "stats", hidden: false, cards: [{ id: "used", hidden: false }] }];

    expect(shape(saved)).toEqual([
      { id: "stats", hidden: false, cards: ["used", "meals", "streak (hidden)"] },
      { id: "use_up", hidden: false, cards: ["foods"] },
      { id: "later", hidden: true, cards: ["again"] },
    ]);
  });

  it("drops unknown, duplicate, misplaced and malformed entries", () => {
    const saved = [
      { id: "retired_row", hidden: false, cards: [] },
      "stats",
      { id: "stats", hidden: "yes", cards: [{ id: "used" }] },
      { id: "stats", hidden: true, cards: [] },
      {
        id: "use_up",
        hidden: false,
        cards: [{ id: "meals", hidden: true }, { id: "foods", hidden: false }, { id: "foods", hidden: true }],
      },
    ];

    expect(shape(saved)).toEqual([
      { id: "stats", hidden: true, cards: ["meals", "used", "streak (hidden)"] },
      { id: "use_up", hidden: false, cards: ["foods"] },
      { id: "later", hidden: true, cards: ["again"] },
    ]);
  });

  it("falls back to the default layout when the saved value is not a list", () => {
    expect(shape({ rows: [] })).toEqual(shape(null));
  });
});

describe("visibleHomeRows", () => {
  it("keeps visible rows with at least one visible card, and only those cards", () => {
    const saved = [
      { id: "stats", hidden: false, cards: [
        { id: "meals", hidden: true },
        { id: "used", hidden: false },
        { id: "streak", hidden: true },
      ] },
      { id: "use_up", hidden: false, cards: [{ id: "foods", hidden: true }] },
      { id: "later", hidden: true, cards: [{ id: "again", hidden: false }] },
    ];

    const rows = visibleHomeRows(resolveHomeLayout(ROWS, CARDS, saved));

    expect(rows.map((r) => [r.row.id, r.cards.map((c) => c.id)])).toEqual([["stats", ["used"]]]);
  });

  it("skips a row whose cards are all hidden even when the row is on", () => {
    const rows = visibleHomeRows(resolveHomeLayout(ROWS, CARDS, null), (card) => card.id !== "foods");

    expect(rows.map((r) => r.row.id)).toEqual(["stats"]);
  });

  it("skips rows the registry has no cards for", () => {
    const rows = visibleHomeRows(resolveHomeLayout([...ROWS, { id: "empty" }], CARDS, null));

    expect(rows.map((r) => r.row.id)).toEqual(["stats", "use_up"]);
  });
});

describe("saving", () => {
  it("round-trips a resolved layout through its saved form", () => {
    const resolved = resolveHomeLayout(ROWS, CARDS, null);

    expect(resolveHomeLayout(ROWS, CARDS, toSavedHomeLayout(resolved))).toEqual(resolved);
    expect(toSavedHomeLayout(resolved)).toEqual(defaultHomeLayout(ROWS, CARDS));
  });
});
