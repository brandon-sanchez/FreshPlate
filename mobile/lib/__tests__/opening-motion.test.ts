import {
  OPENING_S,
  fullRadius,
  growingRadius,
  shrunkButton,
} from "@/lib/opening-motion";

const BUTTON = { x: 24, y: 700, width: 342, height: 54 };
const SCREEN = { width: 390, height: 844 };

describe("opening motion", () => {
  it("starts as the button and becomes a circle before it grows", () => {
    expect(shrunkButton(0, BUTTON, 16)).toEqual({ width: 342, corner: 16, check: 0 });
    expect(shrunkButton(OPENING_S.holds, BUTTON, 16)).toEqual({
      width: 54,
      corner: 27,
      check: 1,
    });
    expect(growingRadius(OPENING_S.holds, BUTTON, 800)).toBe(27);
  });

  it("covers the whole screen when it is done", () => {
    const radius = growingRadius(OPENING_S.done, BUTTON, fullRadius(BUTTON, SCREEN));
    for (const [x, y] of [[0, 0], [390, 0], [0, 844], [390, 844]]) {
      expect(Math.hypot(x - 195, y - 727)).toBeLessThanOrEqual(radius);
    }
  });
});
