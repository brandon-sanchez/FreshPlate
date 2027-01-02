import {
  TOSS_PEAK_S,
  TOSS_S,
  easeInOut,
  mix,
  progress,
  type ChefPose,
  type Placement,
} from "@/lib/chef-motion";
import { SERVE_S, servingPose } from "@/lib/serve-motion";

/**
 * Moments of a failed try, in seconds after it starts: the food is gone for
 * good, the chef looks into the pan, they look sorry, the message shows, and
 * the leaf starts to fall and lands.
 */
export const FAIL_S = {
  gone: SERVE_S.leaves + TOSS_PEAK_S - TOSS_S.leaves,
  looks: 1.7,
  sorry: 2.25,
  message: 2.3,
  leafFalls: 1.65,
  leafLands: 3.95,
} as const;

/** Seconds after which every ending shows only its last moment. */
export const ENDING_OVER_S = 60;

const HAT_TOP = { x: 224, y: 236 } as const;
const LEAF_STARTS_Y = -40;

/**
 * Returns the chef's pose `f` seconds into a failed try: the usual big throw,
 * a wait for food that never comes down, a look into the empty pan, then
 * sorry.
 *
 * @param t - Seconds since the wait began.
 */
export function failingPose(t: number, f: number): ChefPose {
  "worklet";
  const thrown = servingPose(t, Math.min(f, SERVE_S.lands));
  const droop = easeInOut(progress(f, FAIL_S.looks + 0.3, FAIL_S.sorry + 0.35));
  const idle = Math.sin(t * 2.2) * 1.5 * progress(f, 1.2, 1.6);
  return {
    ...thrown,
    face: f < FAIL_S.looks ? thrown.face : f < FAIL_S.sorry ? "down" : "sad",
    bob: thrown.bob + idle * (1 - droop * 0.5) + droop * 14,
    hatTilt: mix(thrown.hatTilt, thrown.hatTilt * 0.35, droop),
    spatula: {
      x: thrown.spatula.x - droop * 6,
      y: thrown.spatula.y + droop * 56,
      rotate: thrown.spatula.rotate - droop * 34,
    },
    tossTime:
      f >= SERVE_S.leaves && f < FAIL_S.gone
        ? TOSS_S.leaves + f - SERVE_S.leaves
        : -1,
  };
}

/**
 * Returns the one leaf that comes back down and settles on the chef's hat, in
 * points of the scene's design.
 *
 * @param bob - The chef's current dip, which the landed leaf follows.
 */
export function fallingLeaf(
  f: number,
  bob: number,
): Placement & { shown: boolean } {
  "worklet";
  const fallen = progress(f, FAIL_S.leafFalls, FAIL_S.leafLands);
  const sway = Math.sin(fallen * 13) * (1 - fallen);
  return {
    x: HAT_TOP.x + sway * 62,
    y: mix(LEAF_STARTS_Y, HAT_TOP.y + bob * 0.28, fallen),
    rotate: sway * 48 + 74 * fallen,
    shown: fallen > 0,
  };
}
