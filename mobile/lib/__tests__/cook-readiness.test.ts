import {
  cookButton,
  cookedLabel,
  readinessByLine,
  readinessPill,
} from "@/lib/cook-readiness";
import type { CookReadiness, ReadinessFood } from "@/types/cook";

const eggs: ReadinessFood = {
  food_id: "eggs",
  name: "Eggs",
  lines: [0, 2],
  state: "low",
  available: 1,
  needed: 3,
  unit: "egg",
};
const butter: ReadinessFood = {
  food_id: null,
  name: "Butter",
  lines: [1],
  state: "missing",
  available: 0,
  needed: null,
  unit: null,
};
const oil: ReadinessFood = {
  food_id: "oil",
  name: "Olive oil",
  lines: [3],
  state: "ready",
  available: 500,
  needed: 29.6,
  unit: "ml",
};
const notReady: CookReadiness = { ready: false, foods: [eggs, butter] };

describe("readinessByLine", () => {
  it("maps every ingredient line to its food, sharing one entry per food", () => {
    const byLine = readinessByLine(notReady);

    expect([...byLine.keys()].sort()).toEqual([0, 1, 2]);
    expect(byLine.get(0)).toBe(eggs);
    expect(byLine.get(2)).toBe(eggs);
    expect(byLine.get(1)).toBe(butter);
  });
});

describe("readinessPill", () => {
  it("names a missing food", () => {
    expect(readinessPill(butter)).toEqual({ label: "Missing", blocksCooking: true });
  });

  it("shows what is left of what is needed for a low food", () => {
    expect(readinessPill(eggs)).toEqual({ label: "Low - have 1 egg of 3 eggs", blocksCooking: true });
    expect(
      readinessPill({ ...oil, state: "low", available: 12, needed: 29.6 })?.label,
    ).toBe("Low - have 12 ml of 30 ml");
  });

  it("says without blocking the cook that a food's amount can't be compared", () => {
    expect(readinessPill({ ...eggs, state: "unknown", needed: null })).toEqual({
      label: "Can't check this one",
      blocksCooking: false,
    });
  });

  it("shows nothing for a covered food", () => {
    expect(readinessPill(oil)).toBeNull();
  });
});

describe("cookedLabel", () => {
  it("counts cooks and hides a recipe never cooked", () => {
    expect(cookedLabel(3)).toBe("Cooked 3×");
    expect(cookedLabel(0)).toBeNull();
  });
});

describe("cookButton", () => {
  it("leaves feed recipes ungated", () => {
    expect(cookButton(undefined)).toEqual({ label: "Cook this", enabled: true, note: null });
  });

  it("enables Cook Again only when every food is ready", () => {
    const ready = { ready: true, foods: [oil] };

    expect(cookButton({ readiness: ready, failed: false, cookedCount: 2 })).toEqual({
      label: "Cook Again",
      enabled: true,
      note: null,
    });
    expect(cookButton({ readiness: notReady, failed: false, cookedCount: 2 })).toEqual({
      label: "Cook Again",
      enabled: false,
      note: "Restock what's missing or low to cook this.",
    });
  });

  it("stays disabled while the check loads or after it fails", () => {
    expect(cookButton({ readiness: undefined, failed: false, cookedCount: 0 })).toEqual({
      label: "Cook this",
      enabled: false,
      note: null,
    });
    expect(cookButton({ readiness: undefined, failed: true, cookedCount: 1 })).toMatchObject({
      label: "Cook Again",
      enabled: false,
    });
  });
});
