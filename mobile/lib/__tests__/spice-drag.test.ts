import {
  closedContentHeight,
  handleAt,
  liftFrom,
  nextSlot,
  offsetOnceClosed,
  slotTop,
  type EditLayout,
  type Slot,
} from "@/lib/spice-drag";

const LAYOUT: EditLayout = {
  top: 40,
  gap: 10,
  groups: [
    { id: "everyday", headerHeight: 62, items: null },
    {
      id: "herbs",
      headerHeight: 60,
      items: [
        { id: "oregano", height: 50 },
        { id: "thyme", height: 50 },
        { id: "sage", height: 50 },
      ],
    },
    { id: "sauces", headerHeight: 60, items: null },
    { id: "warm", headerHeight: 60, items: [{ id: "cloves", height: 50 }] },
  ],
};

function dragTo(id: string, ...centers: number[]): Slot {
  const { rest, height, slot } = liftFrom(LAYOUT, id)!;
  return centers.reduce((at, center) => nextSlot(rest, height, at, center), slot);
}

describe("handleAt", () => {
  it("finds a group by the dots at the start of its header", () => {
    expect(handleAt(LAYOUT, 30, 60)).toEqual({ id: "everyday", top: 40 });
  });

  it("finds an item by its dots, which sit further in", () => {
    expect(handleAt(LAYOUT, 60, 230)).toEqual({ id: "thyme", top: 222 });
  });

  it.each([
    ["a name", 120, 230],
    ["the space before an item's dots", 30, 230],
    ["the gap between two cards", 30, 107],
    ["the space under the last card", 30, 900],
  ])("ignores %s", (_where, x, y) => {
    expect(handleAt(LAYOUT, x, y)).toBeNull();
  });
});

describe("dragging an item", () => {
  it("lands first in the top group when one move passes everything above it", () => {
    const { rest, height, slot } = liftFrom({ ...LAYOUT, groups: LAYOUT.groups.slice(1) }, "sage")!;
    expect(nextSlot(rest, height, slot, 50)).toMatchObject({ groupId: "herbs", index: 0 });
  });

  it("stays put until its middle passes the middle of the next row", () => {
    expect(dragTo("oregano", 246)).toMatchObject({ groupId: "herbs", index: 0 });
    expect(dragTo("oregano", 248)).toMatchObject({ groupId: "herbs", index: 1 });
  });

  it("goes back once its middle passes the row it swapped with", () => {
    expect(dragTo("oregano", 248, 190)).toMatchObject({ groupId: "herbs", index: 0 });
  });

  it("can be first in an open group, under its header", () => {
    expect(dragTo("cloves", 160)).toMatchObject({ groupId: "herbs", index: 0 });
  });

  it("aims at a closed group while over it, and keeps its slot", () => {
    expect(dragTo("oregano", 60)).toEqual({
      kind: "item",
      groupId: "herbs",
      index: 0,
      intoId: "everyday",
    });
  });

  it("stops aiming at a closed group once it leaves", () => {
    expect(dragTo("oregano", 60, 190)).toMatchObject({ groupId: "herbs", intoId: null });
  });

  it("enters an open group at the top of its header when a closed group is above", () => {
    expect(dragTo("oregano", 410, 410)).toMatchObject({ groupId: "warm", index: 0 });
  });

  it("crosses into another open group", () => {
    expect(dragTo("oregano", 460)).toMatchObject({ groupId: "warm", index: 0 });
    expect(dragTo("oregano", 460, 600)).toMatchObject({ groupId: "warm", index: 1 });
  });

  it("returns the same slot when nothing changed, so no render follows", () => {
    const { rest, height, slot } = liftFrom(LAYOUT, "oregano")!;
    expect(nextSlot(rest, height, slot, 200)).toBe(slot);
  });
});

describe("dragging a group", () => {
  it("lifts with every group closed", () => {
    const { rest, height, slot } = liftFrom(LAYOUT, "herbs")!;
    expect(rest.groups.map((g) => g.items)).toEqual([null, null, null]);
    expect(height).toBe(60);
    expect(slot).toEqual({ kind: "group", index: 1 });
    expect(slotTop(rest, height, slot)).toBe(112);
  });

  it("swaps when its middle passes the middle of a neighbor", () => {
    expect(dragTo("herbs", 210)).toEqual({ kind: "group", index: 1 });
    expect(dragTo("herbs", 213)).toEqual({ kind: "group", index: 2 });
    expect(dragTo("herbs", 60)).toEqual({ kind: "group", index: 0 });
    expect(dragTo("herbs", 900)).toEqual({ kind: "group", index: 3 });
  });
});

describe("slotTop", () => {
  it("is where the item will rest", () => {
    const { rest, height } = liftFrom(LAYOUT, "oregano")!;
    const at = (groupId: string, index: number, intoId: string | null = null) =>
      slotTop(rest, height, { kind: "item", groupId, index, intoId });
    expect(at("herbs", 0)).toBe(172);
    expect(at("herbs", 2)).toBe(272);
    expect(at("warm", 0)).toBe(412);
    expect(at("herbs", 0, "sauces")).toBe(332);
  });
});

it("has nothing to lift for an id that is gone", () => {
  expect(liftFrom(LAYOUT, "gone")).toBeNull();
});

describe("closing every group under a lifted one", () => {
  it("leaves out the rows of the open groups", () => {
    expect(closedContentHeight(LAYOUT, 1000)).toBe(800);
  });

  it("scrolls as far as the group moved, within the ends of the list", () => {
    expect(offsetOnceClosed(300, -150, 800, 600)).toBe(150);
    expect(offsetOnceClosed(100, -150, 800, 600)).toBe(0);
    expect(offsetOnceClosed(400, 0, 800, 600)).toBe(200);
    expect(offsetOnceClosed(100, 0, 500, 600)).toBe(0);
  });
});
