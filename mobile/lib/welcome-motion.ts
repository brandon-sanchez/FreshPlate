import type { BodyPose } from "@/components/fridge-chef/kitchen-scene";
import {
  easeInOut,
  easeOutBack,
  mix,
  progress,
  settle,
  type Placement,
} from "@/lib/chef-motion";

/** When the chef starts greeting, in seconds since the scene opened. */
export const GREETING_STARTS_S = 1;
/** One round of waving and lifting the dome off a dish. */
export const GREETING_LOOP_S = 8;
/** A moment with the dome lifted, for a still picture of the scene. */
export const WELCOME_STILL_S = 5;
/** How long an apology takes, and how long the chef takes to get over it. */
export const APOLOGY_S = { starts: 0.95, ends: 0.6 } as const;
/** The middle of the plate's top. */
export const WELCOME_PLATE = { x: 533, y: 460 } as const;
/** The dome's size on the chef's grid. */
export const DOME_SCALE = 0.554;

const WAVING_SHOULDER = { x: 146, y: 372 } as const;
const SERVING_SHOULDER = { x: 399, y: 372 } as const;
const HAT_GRIP = { x: -46 * DOME_SCALE, y: -335 * DOME_SCALE } as const;
const RESTING_HAND = { x: 438, y: 449 } as const;
const HIDDEN_BELOW_COUNTER = 420;
const LIFT = { x: 21, y: 211, rotate: 11 } as const;

const ROUND_S = {
  armUp: [0, 0.3],
  armDown: [1.5, 1.9],
  reach: [1.7, 2.15],
  lift: [2.3, 2.95],
  serve: [2.42, 2.95],
  steamIn: [2.7, 3.2],
  steamOut: [5.9, 6.3],
  close: [6.3, 6.85],
  clear: [6.35, 6.6],
  letGo: [6.95, 7.35],
} as const;

const APOLOGY_SHARES = {
  calm: [0, 0.3],
  grab: [0, 0.34],
  sadAt: 0.26,
  lift: [0.36, 1],
} as const;

type ChefGridPoint = { x: number; y: number };

/** An arm drawn as a curve from the shoulder, past the elbow, to the hand. */
export type ArmPose = { shoulder: ChefGridPoint; elbow: ChefGridPoint; hand: ChefGridPoint };

/** How the chef, the dome and the dish stand at one moment. */
export type WelcomePose = {
  body: BodyPose;
  /** The body's turn around its feet, in degrees. */
  lean: number;
  /** The arm on the left of the picture, which waves. */
  waving: ArmPose;
  /** The arm on the right of the picture, which lifts the dome. */
  serving: ArmPose;
  /** 0 with the serving arm behind the counter, 1 with its hand on the dome. */
  reach: number;
  /** The dome's middle bottom, and how far it is squashed. */
  dome: Placement & { squash: number };
  /** How many dishes came before the one on the plate. */
  dish: number;
  /** How far the dish has popped up, from 0 to 1. */
  served: number;
  /** The steam's strength, from 0 to 1. */
  steam: number;
};

function during(t: number, [from, to]: readonly [number, number]) {
  "worklet";
  return easeInOut(progress(t, from, to));
}

/**
 * Returns the sign-in scene `t` seconds after it opened.
 *
 * @param sorry - How far into an apology the chef is, from 0 to 1. At 1 they
 * look sorry and hold the dome over an empty plate.
 */
export function welcomePose(t: number, sorry: number): WelcomePose {
  "worklet";
  const sinceStart = t - GREETING_STARTS_S;
  const greeting = sinceStart >= 0;
  const round = greeting ? sinceStart % GREETING_LOOP_S : -1;
  const calm = 1 - during(sorry, APOLOGY_SHARES.calm);
  const sorryLift = during(sorry, APOLOGY_SHARES.lift);

  const raised =
    during(round, ROUND_S.armUp) * (1 - during(round, ROUND_S.armDown));
  const sway = Math.sin(round * 10.5) * raised * calm;
  const lifted =
    during(round, ROUND_S.lift) * (1 - during(round, ROUND_S.close)) * calm;
  const open = Math.max(lifted, sorryLift);
  const reach = Math.max(
    during(round, ROUND_S.reach) * (1 - during(round, ROUND_S.letGo)),
    during(sorry, APOLOGY_SHARES.grab),
  );
  const landing = settle(round - ROUND_S.close[1], 3, 9) * calm;

  const rise =
    (1 - easeOutBack(progress(t, 0.25, 0.85))) * HIDDEN_BELOW_COUNTER;
  const bob = (Math.sin(t * 3) * 3 - raised * 5 - lifted * 5) * calm;

  let face: BodyPose["face"] = "happy";
  if (sorry > APOLOGY_SHARES.sadAt) face = "sad";
  else if (calm > 0.6 && round > 2.3 && round < 3.5) face = "up";
  else if (calm > 0.6 && round > 1.8 && round <= 2.3) face = "down";

  const dome = {
    x: WELCOME_PLATE.x + open * LIFT.x,
    y:
      WELCOME_PLATE.y -
      open * LIFT.y +
      open * Math.sin(t * 1.6) * 3.5 -
      Math.abs(landing) * 7,
    rotate: open * LIFT.rotate,
    squash: landing * 0.03,
  };
  const turn = (dome.rotate * Math.PI) / 180;
  const grip = {
    x: dome.x + HAT_GRIP.x * Math.cos(turn) - HAT_GRIP.y * Math.sin(turn),
    y: dome.y + HAT_GRIP.x * Math.sin(turn) + HAT_GRIP.y * Math.cos(turn),
  };
  const swing = Math.sin(Math.PI * reach);
  const servingShoulder = {
    x: SERVING_SHOULDER.x,
    y: SERVING_SHOULDER.y + rise + bob * 0.4,
  };

  return {
    body: {
      face,
      bob,
      rise,
      eyesOpen: t % 2.9 > 2.78 ? 0.12 : 1,
      hatTilt: Math.sin(t * 3 - 0.8) * 1.3 - sway * 3,
    },
    lean: sway * 1.6 - open * 2,
    waving: {
      shoulder: { x: WAVING_SHOULDER.x, y: WAVING_SHOULDER.y + rise },
      elbow: { x: mix(64, 58, raised), y: mix(430, 385, raised) + rise },
      hand: {
        x: mix(70, 90, raised) + sway * 20,
        y: mix(452, 206, raised) + Math.abs(sway) * 8 + rise,
      },
    },
    serving: {
      shoulder: servingShoulder,
      elbow: {
        x: servingShoulder.x + mix(46, 82, reach),
        y: servingShoulder.y + mix(36, 21, reach),
      },
      hand: {
        x: mix(RESTING_HAND.x, grip.x, reach) - swing * 28,
        y: mix(RESTING_HAND.y + rise, grip.y, reach) - swing * 93,
      },
    },
    reach,
    dome,
    dish: greeting ? Math.floor(sinceStart / GREETING_LOOP_S) : 0,
    served:
      sorryLift > 0
        ? 0
        : progress(round, ROUND_S.serve[0], ROUND_S.serve[1]) *
          (1 - during(round, ROUND_S.clear)),
    steam:
      progress(round, ROUND_S.steamIn[0], ROUND_S.steamIn[1]) *
      (1 - progress(round, ROUND_S.steamOut[0], ROUND_S.steamOut[1])) *
      calm,
  };
}
