import {
  INTRO_S,
  LOOP_S,
  PAN_PLACES,
  cookingPose,
  foodInPan,
  tossPeakAt,
  tossesBy,
} from "@/lib/chef-motion";

const FRAME_S = 1 / 60;
const MAX_UNITS_PER_FRAME = 80;

const places = (t: number) => {
  const pose = cookingPose(t);
  return {
    pan: pose.pan,
    spatula: pose.spatula,
    ...Object.fromEntries(
      PAN_PLACES.map((place, i) => [`food ${i}`, foodInPan(t, pose, place, i)]),
    ),
  };
};

describe("chef motion", () => {
  it("never jumps from one frame to the next", () => {
    let before = places(0);
    for (let t = FRAME_S; t < INTRO_S + LOOP_S * 2; t += FRAME_S) {
      const now = places(t);
      for (const part of Object.keys(now) as (keyof typeof now)[]) {
        const moved = Math.hypot(now[part].x - before[part].x, now[part].y - before[part].y);
        if (moved > MAX_UNITS_PER_FRAME) {
          throw new Error(`${part} jumps ${moved.toFixed()} units at ${t.toFixed(2)} s`);
        }
      }
      before = now;
    }
  });

  it("has all the food far above the pan when the food changes", () => {
    for (const count of [1, 2, 7]) {
      const t = tossPeakAt(count);
      PAN_PLACES.forEach((place, i) => {
        expect(foodInPan(t, cookingPose(t), place, i).y).toBeLessThan(-400);
      });
    }
  });

  it("counts a toss once the food passes its peak", () => {
    expect(tossesBy(0)).toBe(0);
    expect(tossesBy(tossPeakAt(1) - 0.01)).toBe(0);
    expect(tossesBy(tossPeakAt(1) + 0.01)).toBe(1);
    expect(tossesBy(tossPeakAt(5) + 0.01)).toBe(5);
  });

  it("keeps the chef behind the counter until they pop up", () => {
    expect(cookingPose(0).rise).toBeGreaterThan(150);
    expect(cookingPose(0).armsShown).toBe(0);
    expect(cookingPose(1).rise).toBeCloseTo(0);
  });
});
