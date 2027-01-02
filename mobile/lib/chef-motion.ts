import type { ChefFace } from "@/components/fridge-chef/chef-art";

/** How long the chef takes to pop up and fill the pan before the first loop. */
export const INTRO_S = 2.2;
/** One loop of stirring and tossing. */
export const LOOP_S = 4.6;
/** When in a loop the food leaves the pan and when it lands again. */
export const TOSS_S = { leaves: 2.55, lands: 3.85 } as const;
/** When in a loop the food is at its highest. */
export const TOSS_PEAK_S = (TOSS_S.leaves + TOSS_S.lands) / 2;
/** A moment with the chef at rest, for a still picture of the scene. */
export const STILL_S = 1.9;

/** The pan's rim center and half its width. */
export const PAN = { x: 262, y: 420, halfWidth: 132 } as const;
/** Where the arms leave the body. */
export const SHOULDERS = { left: { x: 142, y: 364 }, right: { x: 376, y: 364 } } as const;

const TOSS_HEIGHT = 1080;
const DROP_HEIGHT = 520;
const HIDDEN_BELOW_COUNTER = 160;

/** The pan's four places for food: position, tilt, size and behavior in the air. */
export const PAN_PLACES = [
  { x: -44, y: -6, tilt: -6, size: 1, height: 1, spin: 1, lag: 0 },
  { x: 34, y: -10, tilt: 12, size: 0.9, height: 1.25, spin: -1, lag: 0.03 },
  { x: 70, y: 2, tilt: 0, size: 0.9, height: 0.95, spin: 1, lag: 0.06 },
  { x: 8, y: 4, tilt: -50, size: 0.8, height: 1.42, spin: -2, lag: 0.05 },
] as const;

/** One of {@link PAN_PLACES}. */
export type PanPlace = (typeof PAN_PLACES)[number];

/** A place on the chef's 520 by 545 drawing grid and a turn in degrees. */
export type Placement = { x: number; y: number; rotate: number };

/** How the chef holds themself at one moment. */
export type ChefPose = {
  face: ChefFace;
  /** How far the body dips, in grid units. Negative is a stretch upward. */
  bob: number;
  /** How far the body is still below its standing height. */
  rise: number;
  /** 0 while the arms are hidden behind the counter, 1 once they show. */
  armsShown: number;
  /** 1 with open eyes, near 0 in a blink. */
  eyesOpen: number;
  hatTilt: number;
  pan: Placement;
  /** The spatula's grip, which the left hand holds. */
  spatula: Placement;
  /** Seconds into the loop while food is in the air, or -1. */
  tossTime: number;
};

function clamp01(x: number) {
  "worklet";
  return Math.min(1, Math.max(0, x));
}

/** Returns how far `t` is from `from` to `to`, from 0 to 1. */
export function progress(t: number, from: number, to: number) {
  "worklet";
  return clamp01((t - from) / (to - from));
}

/** Returns the value `p` of the way from `a` to `b`. */
export function mix(a: number, b: number, p: number) {
  "worklet";
  return a + (b - a) * p;
}

/** Eases out with a cubic curve. */
export function easeOut(p: number) {
  "worklet";
  return 1 - (1 - p) ** 3;
}

/** Eases in and out with a cubic curve. */
export function easeInOut(p: number) {
  "worklet";
  return p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
}

/** Eases out past the end and back. */
export function easeOutBack(p: number) {
  "worklet";
  return 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
}

/** Returns a wobble that starts at `t` 0 and dies away. */
export function settle(t: number, frequency: number, damping: number) {
  "worklet";
  return t < 0 ? 0 : Math.exp(-damping * t) * Math.sin(t * frequency * 2 * Math.PI);
}

/** Returns how many tosses have passed their peak, which picks the food and words shown. */
export function tossesBy(t: number) {
  "worklet";
  return Math.max(0, Math.floor((t - INTRO_S - TOSS_PEAK_S) / LOOP_S) + 1);
}

/** Returns when toss number `count` reaches its peak, the first being 1. */
export function tossPeakAt(count: number) {
  "worklet";
  return INTRO_S + TOSS_PEAK_S + (count - 1) * LOOP_S;
}

/** Returns the chef's pose `t` seconds into the wait. */
export function cookingPose(t: number): ChefPose {
  "worklet";
  const loop = t < INTRO_S ? -1 : (t - INTRO_S) % LOOP_S;
  const stirring =
    loop < 0
      ? 0
      : easeInOut(progress(loop, 0.15, 0.5)) *
        (1 - easeInOut(progress(loop, 1.9, 2.3)));
  const stir = loop * 7.2;
  const dip =
    easeInOut(progress(loop, 2.2, 2.48)) *
    (1 - easeOut(progress(loop, 2.48, 2.62)));
  const throwUp =
    easeOut(progress(loop, 2.48, 2.64)) *
    (1 - easeInOut(progress(loop, 2.72, 3.3)));
  const landing = loop < 0 ? 0 : settle(loop - TOSS_S.lands, 2.6, 6);
  const enter = easeOutBack(progress(t, 0, 0.55));

  let face: ChefFace = "happy";
  if (loop < 0 ? t > 0.5 && t < 1.75 : loop > 2.2 && loop < 3.55) face = "up";
  else if (stirring > 0.4) face = "down";

  return {
    face,
    bob: Math.sin(t * 3.4) * 2.5 + dip * 9 - throwUp * 9 + landing * 5,
    rise: (1 - enter) * HIDDEN_BELOW_COUNTER,
    armsShown: clamp01((enter - 0.62) * 8),
    eyesOpen: t % 3.1 > 2.98 ? 0.12 : 1,
    hatTilt: Math.sin(t * 3.4 - 0.8) * 1.4,
    pan: {
      x: PAN.x + stirring * Math.sin(stir + 1) * 3,
      y: PAN.y + dip * 24 - throwUp * 34 + landing * 16,
      rotate: dip * 7 - throwUp * 13 + landing * 2,
    },
    spatula: {
      x: mix(42, PAN.x - 112 + Math.sin(stir) * 20, stirring),
      y: mix(292, PAN.y - 132 + Math.cos(stir) * 5, stirring),
      rotate: mix(-14, 150 + Math.sin(stir) * 9, stirring),
    },
    tossTime:
      loop > TOSS_S.leaves - 0.06 && loop < TOSS_S.lands + 0.1 ? loop : -1,
  };
}

/** Returns where the right hand grips the pan's handle. */
export function panGrip({ pan }: ChefPose) {
  "worklet";
  const angle = (pan.rotate * Math.PI) / 180;
  const reach = PAN.halfWidth + 58;
  return {
    x: pan.x + reach * Math.cos(angle),
    y: pan.y + reach * Math.sin(angle) - 6,
  };
}

/**
 * Returns where the food at one place in the pan is. It drops in during the
 * intro, slides while the chef stirs, and flies up in each toss.
 *
 * @param index - The place's index in {@link PAN_PLACES}.
 */
export function foodInPan(
  t: number,
  pose: ChefPose,
  place: PanPlace,
  index: number,
): Placement & { shown: boolean } {
  "worklet";
  const { pan, tossTime, face } = pose;
  const dropAt = 0.42 + index * 0.3;
  const dropped = progress(t, dropAt, dropAt + 0.42);
  let x: number = place.x;
  let y: number = place.y;
  let rotate: number = place.tilt;
  if (dropped < 1) {
    y -= (1 - dropped * dropped) * DROP_HEIGHT;
    rotate += (1 - dropped) * 200 * place.spin;
  } else {
    y -= Math.abs(settle(t - dropAt - 0.42, 1.6, 7)) * 26;
  }
  if (tossTime >= 0) {
    const leaves = TOSS_S.leaves + place.lag * 0.5;
    const flight = progress(tossTime, leaves, TOSS_S.lands);
    y -= 4 * TOSS_HEIGHT * place.height * flight * (1 - flight);
    rotate += 360 * place.spin * flight;
  } else if (face === "down") {
    x += Math.sin(t * 7.2 + index * 1.7) * 5;
    rotate += Math.sin(t * 7.2 + index) * 6;
  }
  const held = tossTime >= 0 ? clamp01(1 - (tossTime - TOSS_S.leaves) * 6) : 1;
  const angle = (pan.rotate * Math.PI) / 180;
  return {
    x: pan.x + x * Math.cos(angle) - y * Math.sin(angle) * held,
    y: PAN.y + (pan.y - PAN.y) * held + y + x * Math.sin(angle) * held,
    rotate: rotate + pan.rotate * held,
    shown: t >= dropAt,
  };
}
