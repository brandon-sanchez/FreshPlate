import type { Drawing } from "@/components/fridge-chef/drawing";
import { FOOD_ART } from "@/components/fridge-chef/food-art";

const INK = `stroke="#081A36" stroke-linejoin="round" stroke-linecap="round"`;

const SOUP: Drawing = {
  box: [-98, -81, 196, 89],
  svg: `<path fill="#FFFDF6" stroke-width="9" ${INK} d="M-92 -56H92C90 -14 52 2 0 2S-90 -14 -92 -56Z"/><ellipse cy="-56" rx="92" ry="19" fill="#FFFDF6" stroke-width="9" ${INK}/><ellipse cy="-55" rx="76" ry="12" fill="#F26B3A"/><path d="M-34 -57Q-12 -63 8 -56T44 -57" fill="none" stroke="#FFE3D2" stroke-width="5" stroke-linecap="round"/>`,
};

/** One drawing on a plate, measured from the middle of the plate's top. */
export type DishPiece = {
  drawing: Drawing;
  x: number;
  y: number;
  rotate: number;
  size: number;
};

function piece(
  drawing: Drawing,
  x: number,
  y: number,
  rotate: number,
  size: number,
): DishPiece {
  return { drawing, x, y, rotate, size };
}

/** The finished dishes the chef serves, back to front. */
export const DISHES: readonly (readonly DishPiece[])[] = [
  [
    piece(FOOD_ART.salmon, -58, -34, -6, 1.15),
    piece(FOOD_ART.greens, 44, -46, 24, 0.9),
    piece(FOOD_ART.lemon, 84, -32, 0, 0.95),
  ],
  [
    piece(FOOD_ART.pancake, 0, -22, 0, 1.12),
    piece(FOOD_ART.pancake, 0, -50, 0, 1.02),
    piece(FOOD_ART.strawberry, -16, -92, -8, 0.8),
    piece(FOOD_ART.blueberries, 34, -86, 0, 0.72),
  ],
  [
    piece(FOOD_ART.chicken, -52, -44, 0, 1.15),
    piece(FOOD_ART.broccoli, 46, -40, 0, 1.1),
    piece(FOOD_ART.carrot, 100, -42, 26, 0.9),
  ],
  [piece(SOUP, 0, 0, 0, 1), piece(FOOD_ART.greens, -18, -70, 64, 0.42)],
];
