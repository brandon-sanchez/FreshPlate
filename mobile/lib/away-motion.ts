import { easeInOut, mix, progress } from "@/lib/chef-motion";
import { SERVE_S } from "@/lib/serve-motion";

/** Widths in points of the circle, the finished plate, and the open labels. */
export const AWAY_SIZE = {
  circle: 80,
  plate: 68,
  label: 274,
  failedLabel: 320,
} as const;
/** Space between the circle and the screen's right edge, in points. */
export const AWAY_MARGIN = 16;

/** How long the kitchen takes to shrink into the circle, in seconds. */
export const SHRINK_S = 0.46;
/** How long the lid takes to lift before the plate grows, in seconds. */
export const LIFT_S = 0.34;

/**
 * Moments after the recipes' food lands, in seconds: the logo's dome drops
 * and closes over it, the circle tightens into the logo, the logo takes over,
 * and its label starts to open and is open.
 */
export const COVER_S = {
  drops: 0,
  closes: 0.34,
  tightens: 0.5,
  takesOver: 0.84,
  opens: 1.12,
  isOpen: 1.5,
} as const;

/** Seconds into a failed try when the circle slides aside for its label. */
export const FAILED_LABEL_S = 2;

const COOKING_CIRCLE = { x: 220, y: 368, diameter: 308 } as const;
const SERVING_CIRCLE = { x: 166, y: 388, diameter: 370 } as const;
const SCENE_PLATE = { x: 66, y: 474 } as const;
const LOGO_PLATE = { x: 34, y: 50, scale: 0.39 } as const;

/** The screen the circle floats on, in points. */
export type AwayScreen = {
  width: number;
  height: number;
  /** How far the circle's bottom edge is above the screen's. */
  bottom: number;
  /** Where the full-size scene sits on the screen. */
  sceneScale: number;
  sceneLeft: number;
  sceneTop: number;
};

/**
 * Returns the window onto the kitchen and how the full-size scene sits in it.
 *
 * @param small - 0 when the kitchen fills the screen, 1 in the circle.
 * @param served - Seconds into serving, or a negative number before it.
 */
export function awayWindow(small: number, served: number, screen: AwayScreen) {
  "worklet";
  const { width, height, bottom, sceneScale, sceneLeft, sceneTop } = screen;
  const turned = easeInOut(progress(served, 0, 0.55));
  const tight = easeInOut(
    progress(
      served - SERVE_S.lands,
      COVER_S.tightens,
      COVER_S.takesOver + 0.04,
    ),
  );
  const size = mix(AWAY_SIZE.circle, AWAY_SIZE.plate, tight);
  const viewX = mix(COOKING_CIRCLE.x, SERVING_CIRCLE.x, turned);
  const viewY = mix(COOKING_CIRCLE.y, SERVING_CIRCLE.y, turned);
  const diameter = mix(COOKING_CIRCLE.diameter, SERVING_CIRCLE.diameter, turned);
  const circleScale = AWAY_SIZE.circle / diameter;
  const designScale = mix(circleScale, LOGO_PLATE.scale, tight);
  const designX = mix(
    AWAY_SIZE.circle / 2 - viewX * circleScale,
    LOGO_PLATE.x - SCENE_PLATE.x * LOGO_PLATE.scale,
    tight,
  );
  const designY = mix(
    AWAY_SIZE.circle / 2 - viewY * circleScale,
    LOGO_PLATE.y - SCENE_PLATE.y * LOGO_PLATE.scale,
    tight,
  );
  const scale = designScale / sceneScale;
  return {
    left: mix(0, width - AWAY_MARGIN - size, small),
    top: mix(0, height - bottom - size, small),
    width: mix(width, size, small),
    height: mix(height - bottom, size, small),
    corner: (size / 2) * small,
    sceneX: mix(0, designX - sceneLeft * scale, small),
    sceneY: mix(0, designY - sceneTop * scale, small),
    sceneScale: mix(1, scale, small),
  };
}
