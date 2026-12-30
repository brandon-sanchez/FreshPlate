/** The space around the front card, in points. */
export type StackInsets = {
  /** Room above the front card for the edge of the card before it. */
  top: number;
  /** Room under the front card for the next edges and the gap to the bar. */
  bottom: number;
};

/** How far each card behind the front one sticks out, in points. */
export type StackEdges = {
  /** The top edge of the card before the front one. */
  above: number;
  /** The bottom edge of the next card. */
  below: number;
  /** The bottom edge of the card after that. */
  belowNext: number;
};

/** How much narrower each step back in the stack is. */
const SCALE_STEP = 0.07;
/**
 * How far a card lifts, in points, halfway between the front and its place
 * behind the next card. It makes the card keep up with the finger, so a swipe
 * reads as moving that card to the back.
 */
const LIFT = 44;
/** Cards this many steps back, or more, are hidden. */
export const STACK_DEPTH = 3;

/** How much room the stack keeps around the front card, by screen height. */
export type StackSpacing = { insets: StackInsets; edges: StackEdges };

const SHORT: StackSpacing = {
  insets: { top: 13, bottom: 25 },
  edges: { above: 8, below: 9, belowNext: 7 },
};
const ROOMY: StackSpacing = {
  insets: { top: 18, bottom: 36 },
  edges: { above: 12, below: 13, belowNext: 11 },
};

/** Returns the spacing for a short or a roomy stage. */
export function stackSpacing(roomy: boolean): StackSpacing {
  return roomy ? ROOMY : SHORT;
}

/**
 * Where a card sits when it is `distance` steps from the front: 0 is the
 * front card, positive cards come next, negative ones were already seen.
 */
export function cardPlacement(
  distance: number,
  cardHeight: number,
  edges: StackEdges,
) {
  "worklet";
  const depth = Math.min(STACK_DEPTH, Math.abs(distance));
  const scale = 1 - depth * SCALE_STEP;
  const shrink = (cardHeight * (1 - scale)) / 2;
  const edge =
    distance < 0
      ? -Math.min(1, depth) * edges.above -
        (depth < 1 ? 4 * depth * (1 - depth) * LIFT : 0)
      : Math.min(1, depth) * edges.below +
        Math.max(0, Math.min(1, depth - 1)) * edges.belowNext;
  // Only the nearest seen card shows, so the top of the stack stays calm.
  const visibleSteps = distance < 0 ? 2 : STACK_DEPTH;
  return {
    scale,
    translateY: Math.sign(distance) * shrink + edge,
    opacity: Math.max(0, Math.min(1, visibleSteps - depth)),
  };
}

/**
 * Follows a finger past the ends of a range with growing resistance.
 *
 * @param give - The most it can move past either end, in the range's unit.
 */
export function rubberBand(
  value: number,
  min: number,
  max: number,
  give: number,
) {
  "worklet";
  if (value < min) return min - give * (1 - 1 / (1 + (min - value) / give));
  if (value > max) return max + give * (1 - 1 / (1 + (value - max) / give));
  return value;
}
