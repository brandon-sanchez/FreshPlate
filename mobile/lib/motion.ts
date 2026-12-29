import { Easing } from "react-native-reanimated";

/**
 * The spring the tab bar's selection pill uses, critically damped so it
 * settles without bouncing. Controls that move a selection, such as the
 * segmented control's indicator and the sort menu's highlight, share it so
 * every selection moves the same way.
 */
export const TAB_SPRING = { stiffness: 320, damping: 30, mass: 0.7 } as const;

/** The spring a dropdown menu opens with, overshooting by about 3 percent. */
export const MENU_SPRING = { stiffness: 380, damping: 26, mass: 0.8 } as const;

/** How long a dropdown menu takes to close, in milliseconds. */
export const MENU_CLOSE_MS = 140;

/** The duration in milliseconds and the easing that sections and menu rows open and close with. */
export const COLLAPSE = {
  duration: 240,
  easing: Easing.out(Easing.cubic),
} as const;

/** The duration in milliseconds and the easing of a drag's slides: rows making room, and a drop landing. */
export const SLIDE = {
  duration: 220,
  easing: Easing.bezier(0.2, 0.8, 0.2, 1),
} as const;

/**
 * How a just-added item's glow fades in, holds and fades out: durations in
 * milliseconds, and the easing of both fades. Nothing moves, so it plays the
 * same with Reduce Motion on.
 */
export const GLOW_FADE = {
  inMs: 420,
  holdMs: 600,
  outMs: 1000,
  easing: Easing.inOut(Easing.sin),
} as const;

/**
 * The longest fade allowed when Reduce Motion is on, in milliseconds. Slides
 * and scales become fades of at most this long.
 */
export const REDUCED_FADE_MS = 150;
