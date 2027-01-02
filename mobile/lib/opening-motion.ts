import { easeInOut, easeOut, mix, progress } from "@/lib/chef-motion";

/**
 * How the sign-in page opens onto Home, in seconds since signing in worked.
 * The tapped button shrinks into a circle with a check mark, waits at `holds`
 * until Home is there, and grows into Home.
 */
export const OPENING_S = {
  shrinks: [0, 0.24],
  checks: [0.18, 0.42],
  holds: 0.5,
  grows: [0.54, 1.12],
  clears: [0.6, 0.95],
  /** When Home covers the clock at the top of the screen. */
  coversClock: 0.95,
  nameRises: [0.84, 1.32],
  greetingRises: [0.9, 1.4],
  done: 1.4,
} as const;

/** A box on the screen, in points. */
export type Box = { x: number; y: number; width: number; height: number };

/** The tapped button, or the circle it became, at one moment. */
export type ButtonShape = {
  width: number;
  corner: number;
  /** How much of the check mark is drawn, from 0 to 1. */
  check: number;
};

/** Returns the tapped button's shape while it shrinks into a circle. */
export function shrunkButton(t: number, button: Box, corner: number): ButtonShape {
  "worklet";
  const shrunk = easeInOut(progress(t, ...OPENING_S.shrinks));
  return {
    width: mix(button.width, button.height, shrunk),
    corner: mix(corner, button.height / 2, shrunk),
    check: easeOut(progress(t, ...OPENING_S.checks)),
  };
}

/** Returns the radius of the circle around the button that reaches every corner of the screen. */
export function fullRadius(button: Box, screen: { width: number; height: number }) {
  "worklet";
  const x = button.x + button.width / 2;
  const y = button.y + button.height / 2;
  return Math.hypot(
    Math.max(x, screen.width - x),
    Math.max(y, screen.height - y),
  );
}

/** Returns the growing circle's radius, which starts at the shrunken button's. */
export function growingRadius(t: number, button: Box, full: number) {
  "worklet";
  return mix(
    button.height / 2,
    full,
    easeInOut(progress(t, ...OPENING_S.grows)),
  );
}
