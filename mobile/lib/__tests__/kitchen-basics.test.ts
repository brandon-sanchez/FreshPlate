import {
  addBasic,
  addGroup,
  cleanName,
  findBasic,
  keepTicks,
  MAX_BASICS,
  MAX_GROUPS,
  moveBasic,
  moveGroup,
  removeBasic,
  removeGroup,
  renameBasic,
  renameGroup,
  sameArrangement,
  setOnHand,
  stepBasic,
  type Edit,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";

const LIST: KitchenBasicsList = [
  {
    id: "everyday",
    name: "Everyday spices",
    basics: [
      { id: "cumin", name: "Cumin", onHand: true },
      { id: "paprika", name: "Paprika", onHand: false },
    ],
  },
  {
    id: "herbs",
    name: "Dried herbs",
    basics: [{ id: "thyme", name: "Thyme", onHand: true }],
  },
  { id: "warm", name: "Warm spices", basics: [] },
];

function outline(list: KitchenBasicsList) {
  return list.map((g) => `${g.name}: ${g.basics.map((b) => b.name).join(", ")}`);
}

function listOf(edit: Edit) {
  if (!edit.ok) throw new Error(`refused: ${edit.refusal}`);
  return edit.list;
}

function many(count: number, prefix: string) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i}`,
    name: `${prefix} ${i}`,
    onHand: false,
  }));
}

describe("adding", () => {
  it("puts a ticked item at the end of its group with a tidy name", () => {
    const list = listOf(addBasic(LIST, { id: "new", name: "  grandma's   rub ", groupId: "everyday" }));
    expect(outline(list)[0]).toBe("Everyday spices: Cumin, Paprika, Grandma's rub");
    expect(findBasic(list, "Grandma's rub")?.basic.onHand).toBe(true);
  });

  it("refuses a name another group already has, however it is written", () => {
    expect(addBasic(LIST, { id: "new", name: "THYME ", groupId: "everyday" })).toEqual({
      ok: false,
      refusal: "duplicate",
    });
  });

  it.each([
    ["तेल", "तिल"],
    ["Five-spice", "Five spice"],
    ["C++", "C"],
  ])("tells %s and %s apart, as the database does", (listed, name) => {
    const list = listOf(addBasic(LIST, { id: "listed", name: listed, groupId: "warm" }));
    expect(outline(listOf(addBasic(list, { id: "new", name, groupId: "warm" })))[2]).toBe(
      `Warm spices: ${listed}, ${name}`,
    );
  });

  it("takes a name with no letter or digit", () => {
    expect(addBasic(LIST, { id: "new", name: "🌶️", groupId: "everyday" }).ok).toBe(true);
  });

  it.each(["", "   ", "x".repeat(41)])("refuses the name %j", (name) => {
    expect(addBasic(LIST, { id: "new", name, groupId: "everyday" })).toEqual({
      ok: false,
      refusal: "invalid-name",
    });
  });

  it("refuses an item once the household has 200", () => {
    const full = [{ id: "g", name: "All", basics: many(MAX_BASICS, "Spice") }];
    expect(addBasic(full, { id: "new", name: "Sumac", groupId: "g" })).toEqual({
      ok: false,
      refusal: "list-full",
    });
  });

  it("refuses a group that is gone", () => {
    expect(addBasic(LIST, { id: "new", name: "Sumac", groupId: "gone" })).toEqual({
      ok: false,
      refusal: "missing",
    });
  });
});

it("refuses a name that matches another only once it is capitalized", () => {
  const withFlour = listOf(addBasic(LIST, { id: "flour", name: "Flour", groupId: "warm" }));
  const list = listOf(addGroup(withFlour, { id: "flours", name: "Flours" }));
  const duplicate = { ok: false, refusal: "duplicate" };

  expect(addBasic(list, { id: "new", name: "\uFB02our", groupId: "warm" })).toEqual(duplicate);
  expect(renameBasic(list, "cumin", "\uFB02our")).toEqual(duplicate);
  expect(addGroup(list, { id: "new", name: "\uFB02ours" })).toEqual(duplicate);
  expect(renameGroup(list, "herbs", "\uFB02ours")).toEqual(duplicate);
});

describe("items", () => {
  it("ticks and unticks one item", () => {
    const list = setOnHand(LIST, "paprika", true);
    expect(findBasic(list, "Paprika")?.basic.onHand).toBe(true);
    expect(findBasic(setOnHand(list, "cumin", false), "Cumin")?.basic.onHand).toBe(false);
  });

  it("renames in place, and lets an item change only its own casing", () => {
    expect(outline(listOf(renameBasic(LIST, "cumin", "ground cumin")))[0]).toBe(
      "Everyday spices: Ground cumin, Paprika",
    );
    expect(renameBasic(LIST, "cumin", "CUMIN").ok).toBe(true);
    expect(renameBasic(LIST, "cumin", "thyme")).toEqual({ ok: false, refusal: "duplicate" });
  });

  it("moves within a group and across groups", () => {
    expect(outline(listOf(moveBasic(LIST, "cumin", { groupId: "everyday", index: 1 })))[0]).toBe(
      "Everyday spices: Paprika, Cumin",
    );
    expect(outline(listOf(moveBasic(LIST, "cumin", { groupId: "herbs", index: 0 })))).toEqual([
      "Everyday spices: Paprika",
      "Dried herbs: Cumin, Thyme",
      "Warm spices: ",
    ]);
  });

  it("steps out of the end of a group into the next one, and stops at the ends of the list", () => {
    expect(outline(listOf(stepBasic(LIST, "paprika", "down")))).toEqual([
      "Everyday spices: Cumin",
      "Dried herbs: Paprika, Thyme",
      "Warm spices: ",
    ]);
    expect(outline(listOf(stepBasic(LIST, "thyme", "up")))[0]).toBe(
      "Everyday spices: Cumin, Paprika, Thyme",
    );
    expect(outline(listOf(stepBasic(LIST, "paprika", "up")))[0]).toBe(
      "Everyday spices: Paprika, Cumin",
    );
    expect(stepBasic(LIST, "cumin", "up")).toEqual({ ok: false, refusal: "missing" });
  });

  it("removes one item", () => {
    expect(outline(listOf(removeBasic(LIST, "cumin")))[0]).toBe("Everyday spices: Paprika");
    expect(removeBasic(LIST, "gone")).toEqual({ ok: false, refusal: "missing" });
  });
});

describe("groups", () => {
  it("adds an empty group last and refuses a name in use", () => {
    expect(outline(listOf(addGroup(LIST, { id: "g", name: "baking" }))).at(-1)).toBe("Baking: ");
    expect(addGroup(LIST, { id: "g", name: "dried  HERBS" })).toEqual({
      ok: false,
      refusal: "duplicate",
    });
  });

  it("refuses a 31st group", () => {
    const full = many(MAX_GROUPS, "Group").map((g) => ({ id: g.id, name: g.name, basics: [] }));
    expect(addGroup(full, { id: "g", name: "Baking" })).toEqual({
      ok: false,
      refusal: "groups-full",
    });
  });

  it("renames and moves", () => {
    expect(listOf(renameGroup(LIST, "herbs", "Herbs"))[1].name).toBe("Herbs");
    expect(renameGroup(LIST, "herbs", "warm spices")).toEqual({ ok: false, refusal: "duplicate" });
    expect(listOf(moveGroup(LIST, "warm", 0)).map((g) => g.id)).toEqual(["warm", "everyday", "herbs"]);
    expect(moveGroup(LIST, "warm", 3)).toEqual({ ok: false, refusal: "missing" });
  });

  it("keeps a removed group's items in a new Other group", () => {
    const list = listOf(removeGroup(LIST, "everyday", { basics: "keep", otherId: "other" }));
    expect(outline(list)).toEqual([
      "Dried herbs: Thyme",
      "Warm spices: ",
      "Other: Cumin, Paprika",
    ]);
    expect(list.at(-1)?.id).toBe("other");
  });

  it("adds them to the Other group the household already has", () => {
    const withOther = listOf(renameGroup(LIST, "herbs", "Other"));
    const list = listOf(removeGroup(withOther, "everyday", { basics: "keep", otherId: "unused" }));
    expect(outline(list)).toEqual(["Other: Thyme, Cumin, Paprika", "Warm spices: "]);
  });

  it("makes no Other group for a group with nothing to keep", () => {
    const list = listOf(removeGroup(LIST, "warm", { basics: "keep", otherId: "other" }));
    expect(list.map((g) => g.id)).toEqual(["everyday", "herbs"]);
  });

  it("drops the items with the group", () => {
    expect(outline(listOf(removeGroup(LIST, "everyday", { basics: "drop" })))).toEqual([
      "Dried herbs: Thyme",
      "Warm spices: ",
    ]);
  });
});

describe("going back to an earlier list", () => {
  it("keeps ticks made since, and brings removed items back as they were", () => {
    const after = setOnHand(listOf(removeBasic(LIST, "thyme")), "paprika", true);
    const undone = keepTicks(LIST, after);
    expect(outline(undone)).toEqual(outline(LIST));
    expect(findBasic(undone, "Paprika")?.basic.onHand).toBe(true);
    expect(findBasic(undone, "Thyme")?.basic.onHand).toBe(true);
  });

  it("compares names and order, not ticks", () => {
    expect(sameArrangement(LIST, setOnHand(LIST, "paprika", true))).toBe(true);
    expect(sameArrangement(LIST, listOf(moveGroup(LIST, "warm", 0)))).toBe(false);
    expect(sameArrangement(LIST, listOf(renameBasic(LIST, "cumin", "Cumin seed")))).toBe(false);
    expect(sameArrangement(LIST, listOf(removeBasic(LIST, "cumin")))).toBe(false);
  });
});

it("tidies a typed name", () => {
  expect(cleanName("  old   bay ")).toBe("Old bay");
  expect(cleanName("   ")).toBe("");
});
