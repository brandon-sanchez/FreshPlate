import {
  INTRO_S,
  LOOP_S,
  PAN,
  PAN_PLACES,
  TOSS_S,
  cookingPose,
  easeInOut,
  easeOut,
  mix,
  progress,
  settle,
  type ChefPose,
  type Placement,
} from "@/lib/chef-motion";

/**
 * Moments of the finish, in seconds after it starts: the food leaves the
 * pan, it lands on the plate, the plate starts to grow into the recipe card,
 * and the card has taken over.
 */
export const SERVE_S = { leaves: 0.5, lands: 1.3, grows: 1.72, done: 2.5 } as const;

/** The plate on the counter, in points of the scene's 390 by 844 design. */
export const PLATE = { x: 66, y: 470, radius: 60, tilt: 0.3, enterX: -90 } as const;

const THROW_PEAK_Y = -100;
const PEAK_AT = 0.46;
const BLEND_S = 0.22;

const PLATED = [
  { x: -20, y: 2, tilt: -8, size: 1.05 },
  { x: 38, y: -14, tilt: 35, size: 0.85 },
  { x: 40, y: 16, tilt: 0, size: 0.8 },
  { x: 14, y: -28, tilt: -20, size: 0.75 },
] as const;

/**
 * Returns the first moment at or after `t` when the chef can start the
 * finish: after the intro, and never while food is in the air.
 *
 * @param t - Seconds since the wait began.
 */
export function nextServeAt(t: number) {
  if (t < INTRO_S) return INTRO_S;
  const loop = (t - INTRO_S) % LOOP_S;
  const blocked = loop > TOSS_S.leaves - 0.4 && loop < TOSS_S.lands + 0.15;
  return blocked ? t - loop + TOSS_S.lands + 0.15 : t;
}

/**
 * Returns the chef's pose `f` seconds into the finish: a dip, one big throw,
 * then a cheer as the food lands.
 *
 * @param t - Seconds since the wait began, which keeps the cooking going until the throw takes over.
 */
export function servingPose(t: number, f: number): ChefPose {
  "worklet";
  const from = cookingPose(t);
  if (f < 0) return from;
  const dip =
    easeInOut(progress(f, 0.12, 0.4)) * (1 - easeOut(progress(f, 0.4, 0.55)));
  const up =
    easeOut(progress(f, 0.4, 0.56)) * (1 - easeInOut(progress(f, 0.75, 1.25)));
  const cheer = settle(f - SERVE_S.lands, 1.8, 4.5);
  const raised = easeOut(progress(f, SERVE_S.lands, SERVE_S.lands + 0.2));
  const p = easeInOut(progress(f, 0, BLEND_S));
  return {
    ...from,
    face: f < SERVE_S.lands + 0.02 ? "up" : "happy",
    bob: mix(from.bob, dip * 12 - up * 13 - cheer * 16, p),
    pan: {
      x: mix(from.pan.x, PAN.x, p),
      y: mix(from.pan.y, PAN.y + dip * 30 - up * 52, p),
      rotate: mix(from.pan.rotate, dip * 9 - up * 18, p),
    },
    spatula: {
      x: mix(from.spatula.x, 42, p),
      y: mix(from.spatula.y, 292 - up * 22 - raised * 22, p),
      rotate: mix(from.spatula.rotate, -14 - up * 12 - raised * 10, p),
    },
    tossTime: -1,
  };
}

/** A rounded rectangle whose corners may be wider than they are tall. */
export type PlateShape = {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  cornerX: number;
  cornerY: number;
};

/** Where the recipe card's photo is, in the same points as the plate. */
export type PhotoFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
  corner: number;
};

/** Where a plate starts before it grows into the card, like {@link PLATE}. */
export type PlateOrigin = { x: number; y: number; radius: number; enterX: number };

/** Returns how far the plate has grown into the card, from 0 to 1. */
export function growth(f: number) {
  "worklet";
  return easeInOut(progress(f, SERVE_S.grows, SERVE_S.grows + 0.62));
}

/**
 * Returns the plate's outline: it slides in, catches the food, turns to face
 * the cook and grows into the card's photo.
 *
 * @param origin - Where the plate is before it grows. Defaults to the counter.
 */
export function plateShape(
  f: number,
  photo: PhotoFrame,
  origin: PlateOrigin = PLATE,
): PlateShape {
  "worklet";
  const arrived = easeOut(progress(f, 0.45, 1));
  const grown = growth(f);
  const facing = mix(
    PLATE.tilt,
    1,
    easeInOut(progress(f, SERVE_S.grows - 0.1, SERVE_S.grows + 0.34)),
  );
  const squared = easeInOut(progress(f, SERVE_S.grows + 0.16, SERVE_S.grows + 0.6));
  const lift =
    Math.sin(Math.PI * progress(f, SERVE_S.grows - 0.14, SERVE_S.grows + 0.5)) * 30;
  const width = mix(origin.radius * 2, photo.width, grown);
  const height = mix(origin.radius * 2 * facing, photo.height, grown);
  return {
    centerX: mix(mix(origin.enterX, origin.x, arrived), photo.x + photo.width / 2, grown),
    centerY:
      mix(
        origin.y + settle(f - SERVE_S.lands, 2.4, 7) * 9,
        photo.y + photo.height / 2,
        grown,
      ) -
      lift * (1 - grown),
    width,
    height,
    cornerX: mix(width / 2, photo.corner, squared),
    cornerY: mix(height / 2, photo.corner, squared),
  };
}

/** Where the chef's drawing grid sits in the scene's design. */
export type GridPlace = { x: number; y: number; scale: number };

/**
 * Returns one food on its way from the pan to the plate, in points of the
 * scene's design. `arrived` is false until the throw's peak, above the
 * screen, where the food in the pan becomes the recipe's own.
 */
export function thrownFood(
  f: number,
  index: number,
  plate: PlateShape,
  grid: GridPlace,
): Placement & { size: number; opacity: number; arrived: boolean } {
  "worklet";
  const place = PAN_PLACES[index];
  const rest = PLATED[index];
  const launch = servingPose(0, SERVE_S.leaves).pan;
  const angle = (launch.rotate * Math.PI) / 180;
  const fromX =
    grid.x +
    grid.scale * (launch.x + place.x * Math.cos(angle) - place.y * Math.sin(angle));
  const fromY =
    grid.y +
    grid.scale * (launch.y + place.y * Math.cos(angle) + place.x * Math.sin(angle));
  const lands = SERVE_S.lands + place.lag * 1.2;
  const flight = progress(f, SERVE_S.leaves, lands);
  const plateScale = plate.width / 132;
  const toX = plate.centerX + rest.x * plateScale;
  const facing = progress(plate.height / plate.width, PLATE.tilt, 1);
  const toY = plate.centerY + rest.y * plateScale * mix(0.55, 1, facing) - 4;
  const peak = THROW_PEAK_Y - (place.height - 1) * 50;
  const y =
    flight < PEAK_AT
      ? mix(fromY, peak, 1 - (1 - flight / PEAK_AT) ** 2)
      : mix(peak, toY, ((flight - PEAK_AT) / (1 - PEAK_AT)) ** 2);
  const bounce = flight < 1 ? 0 : Math.abs(settle(f - lands, 1.7, 7)) * 16;
  return {
    x: mix(fromX, toX, flight),
    y: y - bounce,
    rotate: mix(place.tilt + launch.rotate, rest.tilt + 360 * place.spin, flight),
    size:
      mix(place.size * grid.scale, rest.size * 0.5 * plateScale, flight) *
      (1 + Math.sin(Math.PI * flight) * 0.35),
    opacity: 1 - progress(f, SERVE_S.grows + 0.1, SERVE_S.grows + 0.36),
    arrived: flight >= PEAK_AT,
  };
}
