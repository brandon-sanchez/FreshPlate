import { AWAY_MARGIN, AWAY_SIZE, awayWindow, labelLayout } from "@/lib/away-motion";
import { SERVE_S } from "@/lib/serve-motion";

const SCREEN = {
  width: 390,
  height: 844,
  bottom: 110,
  sceneScale: 1,
  sceneLeft: 0,
  sceneTop: 0,
};

describe("awayWindow", () => {
  it("leaves the kitchen where the Recipes tab drew it at first", () => {
    expect(awayWindow(0, -1, SCREEN)).toMatchObject({
      left: 0,
      top: 0,
      width: 390,
      sceneX: 0,
      sceneY: 0,
      sceneScale: 1,
    });
  });

  it("ends as a circle above the tab bar, on the right", () => {
    const { left, top, width, height, corner } = awayWindow(1, -1, SCREEN);
    expect(width).toBe(AWAY_SIZE.circle);
    expect(height).toBe(AWAY_SIZE.circle);
    expect(corner).toBe(width / 2);
    expect(left + width).toBe(SCREEN.width - AWAY_MARGIN);
    expect(top + height).toBe(SCREEN.height - SCREEN.bottom);
  });

  it("shows the same part of the kitchen on any screen size", () => {
    const tablet = { ...SCREEN, width: 820, height: 1180, sceneScale: 1.5, sceneLeft: 117, sceneTop: -43 };
    const chefAt = (screen: typeof SCREEN) => {
      const { sceneX, sceneY, sceneScale } = awayWindow(1, -1, screen);
      return [
        sceneX + (screen.sceneLeft + 220 * screen.sceneScale) * sceneScale,
        sceneY + (screen.sceneTop + 368 * screen.sceneScale) * sceneScale,
      ];
    };
    const [x, y] = chefAt(tablet);
    expect(x).toBeCloseTo(AWAY_SIZE.circle / 2);
    expect(y).toBeCloseTo(AWAY_SIZE.circle / 2);
    expect(chefAt(SCREEN)[0]).toBeCloseTo(x);
  });

  it("keeps the plate in view while the dome covers it", () => {
    const { sceneX, sceneY, sceneScale, width } = awayWindow(
      1,
      SERVE_S.lands + 2,
      SCREEN,
    );
    expect(width).toBe(AWAY_SIZE.plate);
    expect(sceneX + 66 * sceneScale).toBeCloseTo(34);
    expect(sceneY + 474 * sceneScale).toBeCloseTo(50);
  });
});

describe("labelLayout", () => {
  it.each(["ready", "failed"] as const)(
    "keeps the %s text clear of the rounded end and inside a small phone",
    (kind) => {
      for (const fontScale of [0.8, 1, 1.2, 3]) {
        const { textStart, textWidth, width } = labelLayout(kind, fontScale);
        expect(width - textStart - textWidth).toBeGreaterThanOrEqual(24);
        expect(width).toBeLessThanOrEqual(360 - 2 * AWAY_MARGIN);
      }
    },
  );
});
