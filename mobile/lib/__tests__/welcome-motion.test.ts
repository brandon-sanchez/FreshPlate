import {
  APOLOGY_S,
  GREETING_LOOP_S,
  GREETING_STARTS_S,
  WELCOME_PLATE,
  WELCOME_STILL_S,
  welcomePose,
} from "@/lib/welcome-motion";

const FRAME_S = 1 / 60;
const MAX_UNITS_PER_FRAME = 70;

const places = (t: number, sorry: number) => {
  const { waving, serving, dome } = welcomePose(t, sorry);
  return { "waving hand": waving.hand, "serving hand": serving.hand, dome };
};

function expectSmooth(sorryAt: (t: number) => number, from: number, to: number) {
  let before = places(from, sorryAt(from));
  for (let t = from + FRAME_S; t < to; t += FRAME_S) {
    const now = places(t, sorryAt(t));
    for (const part of Object.keys(now) as (keyof typeof now)[]) {
      const moved = Math.hypot(
        now[part].x - before[part].x,
        now[part].y - before[part].y,
      );
      if (moved > MAX_UNITS_PER_FRAME) {
        throw new Error(`${part} jumps ${moved.toFixed()} units at ${t.toFixed(2)} s`);
      }
    }
    before = now;
  }
}

describe("welcome motion", () => {
  it("never jumps from one frame to the next", () => {
    expectSmooth(() => 0, 0, GREETING_STARTS_S + GREETING_LOOP_S * 2);
  });

  it.each([1.2, 2.6, 4.5, 5, 7.6, 8.2])(
    "moves smoothly into an apology and back when it starts at %s s",
    (start) => {
      const recovers = start + APOLOGY_S.starts + 1;
      const sorryAt = (t: number) =>
        t < recovers
          ? Math.min(1, Math.max(0, (t - start) / APOLOGY_S.starts))
          : Math.max(0, 1 - (t - recovers) / APOLOGY_S.ends);
      expectSmooth(sorryAt, start - 0.1, recovers + 1);
    },
  );

  it("changes the dish only while the dome covers the plate", () => {
    const change = GREETING_STARTS_S + GREETING_LOOP_S;
    const before = welcomePose(change - FRAME_S, 0);
    const after = welcomePose(change + FRAME_S, 0);
    expect(after.dish).toBe(before.dish + 1);
    for (const { dome, served } of [before, after]) {
      expect(dome.y).toBeCloseTo(WELCOME_PLATE.y, 0);
      expect(served).toBe(0);
    }
  });

  it("holds the dome over the dish in the still picture", () => {
    const still = welcomePose(WELCOME_STILL_S, 0);
    expect(still.served).toBe(1);
    expect(still.reach).toBe(1);
    expect(still.dome.y).toBeLessThan(WELCOME_PLATE.y - 200);
  });

  it("holds the dome over an empty plate with a sad face in a full apology", () => {
    for (let t = 0; t < GREETING_STARTS_S + GREETING_LOOP_S; t += 0.25) {
      const pose = welcomePose(t, 1);
      expect(pose.body.face).toBe("sad");
      expect(pose.served).toBe(0);
      expect(pose.steam).toBe(0);
      expect(pose.dome.y).toBeLessThan(WELCOME_PLATE.y - 200);
    }
  });
});
