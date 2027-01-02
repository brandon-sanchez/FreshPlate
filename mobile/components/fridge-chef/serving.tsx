import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  type SharedValue,
} from "react-native-reanimated";
import { CHEF_INK } from "@/components/fridge-chef/chef-art";
import type { Drawing } from "@/components/fridge-chef/drawing";
import { FOOD_ART, type FoodArt } from "@/components/fridge-chef/food-art";
import {
  CHEF_GRID,
  Layer,
  type SceneFrame,
} from "@/components/fridge-chef/kitchen-scene";
import RecipePhoto from "@/components/recipe-photo";
import { mix, progress } from "@/lib/chef-motion";
import {
  PLATE,
  SERVE_S,
  growth,
  plateShape,
  thrownFood,
  type PhotoFrame,
  type PlateOrigin,
  type PlateShape,
} from "@/lib/serve-motion";
import type { RecipeSuggestion } from "@/types/recipes";

const PLATE_COLORS = {
  rim: "#FEF6EA",
  well: "#FFFFFF",
  wellEdge: "#DCE3D3",
  underside: "#D9D3C2",
  burst: "#FFFFFF",
} as const;
const OUTLINE = 5.5;
const WELL_SHARE = 0.76;
const PHOTO_INSET = 0.12;

const BURST: Drawing = {
  box: [-100, -100, 200, 110],
  svg: `<g stroke="${PLATE_COLORS.burst}" stroke-width="6" stroke-linecap="round">${[
    -78, -52, -26, 0, 26, 52, 78,
  ]
    .map((turn) => `<path transform="rotate(${turn})" d="M0 -66V-82"/>`)
    .join("")}</g>`,
};

/** Draws an ellipse or rounded box. Scaling a circle down gives the wide corners that styles can't. */
function boxStyle(
  { centerX, centerY, width, height, cornerX, cornerY }: PlateShape,
  shrink: number,
  dropY: number,
  scale: number,
) {
  "worklet";
  const boxWidth = Math.max(0, width - shrink * 2);
  const boxHeight = Math.max(0, height - shrink * 2);
  const radiusX = Math.max(0.01, cornerX - shrink);
  const radiusY = Math.max(0.01, cornerY - shrink);
  const flatten = radiusY / radiusX;
  const unscaledHeight = boxHeight / flatten;
  return {
    left: (centerX - boxWidth / 2) * scale,
    top: (centerY + dropY - unscaledHeight / 2) * scale,
    width: boxWidth * scale,
    height: unscaledHeight * scale,
    borderRadius: radiusX * scale,
    transform: [{ scaleY: flatten }],
  };
}

type Shape = { shape: SharedValue<PlateShape>; scale: number };

function PlateLayer({
  shape,
  scale,
  color,
  share = 1,
  shrink = 0,
  drop = 0,
}: Shape & {
  color: string;
  share?: number;
  shrink?: number;
  /** How far below the plate the layer shows while the plate lies flat. */
  drop?: number;
}) {
  const style = useAnimatedStyle(() => {
    const now = shape.get();
    const flat = Math.max(0, 1 - now.height / now.width);
    const weight = Math.min(1, now.width / (PLATE.radius * 2));
    return boxStyle(
      {
        ...now,
        width: now.width * share,
        height: now.height * share,
        cornerX: now.cornerX * share,
        cornerY: now.cornerY * share,
      },
      shrink * weight,
      drop * flat * weight,
      scale,
    );
  });
  return (
    <Animated.View style={[styles.layer, { backgroundColor: color }, style]} />
  );
}

function ThrownFood({
  finish,
  shape,
  scale,
  index,
  from,
  to,
}: Shape & {
  finish: SharedValue<number>;
  index: number;
  from: FoodArt | null;
  to: FoodArt | null;
}) {
  const food = useDerivedValue(() =>
    thrownFood(finish.get(), index, shape.get(), CHEF_GRID),
  );
  const style = useAnimatedStyle(() => {
    const { x, y, rotate, size, opacity } = food.get();
    return {
      opacity: finish.get() < SERVE_S.leaves ? 0 : opacity,
      transform: [
        { translateX: x * scale },
        { translateY: y * scale },
        { rotate: `${rotate}deg` },
        { scale: size / CHEF_GRID.scale },
      ],
    };
  });
  const before = useAnimatedStyle(() => ({ opacity: food.get().arrived ? 0 : 1 }));
  const after = useAnimatedStyle(() => ({ opacity: food.get().arrived ? 1 : 0 }));
  const artScale = scale * CHEF_GRID.scale;
  return (
    <Animated.View style={[styles.origin, style]}>
      {from && <Layer drawing={FOOD_ART[from]} scale={artScale} style={before} />}
      {to && <Layer drawing={FOOD_ART[to]} scale={artScale} style={after} />}
    </Animated.View>
  );
}

/** Props for {@link Serving}. */
export type ServingProps = {
  /** Seconds since the finish started, below 0 before it. */
  finish: SharedValue<number>;
  frame: SceneFrame;
  /** The food in the pan when the finish starts. */
  pan: readonly (FoodArt | null)[];
  /** The food that lands on the plate. */
  dish: readonly (FoodArt | null)[];
  recipe: RecipeSuggestion;
  /** Where the recipe card shows its photo, in the scene's design points. */
  photo: SharedValue<PhotoFrame>;
  /** Where the plate is before it grows. Defaults to the counter. */
  origin?: PlateOrigin;
};

/**
 * Draws the finish in front of the kitchen: the food flies onto a plate, and
 * the plate grows into the first recipe card's photo.
 */
export default function Serving({
  finish,
  frame,
  pan,
  dish,
  recipe,
  photo,
  origin,
}: ServingProps) {
  const { scale, left, top } = frame;
  const shape = useDerivedValue(() => 
    plateShape(finish.get(), photo.get(), origin),
  );
  const plate = useAnimatedStyle(() => ({
    opacity:
      finish.get() > 0.4 ? 1 - progress(growth(finish.get()), 0.8, 1) : 0,
  }));
  const photoStyle = useAnimatedStyle(() => {
    const now = shape.get();
    const f = finish.get();
    const inset = mix(PHOTO_INSET, 0, progress(growth(f), 0.2, 0.95));
    return {
      ...boxStyle(now, inset * Math.min(now.width, now.height), 0, scale),
      opacity:
        progress(f, SERVE_S.grows + 0.08, SERVE_S.grows + 0.4) *
        (1 - progress(f, SERVE_S.done - 0.14, SERVE_S.done)),
    };
  });
  const burst = useAnimatedStyle(() => {
    const p = progress(finish.get(), SERVE_S.lands, SERVE_S.lands + 0.34);
    return {
      opacity: Math.sin(Math.PI * p),
      transform: [
        { translateX: PLATE.x * scale },
        { translateY: PLATE.y * scale },
        { scaleX: 0.8 + p * 0.5 },
        { scaleY: 0.64 + p * 0.4 },
      ],
    };
  });
  const part = { shape, scale };
  return (
    <View
      pointerEvents="none"
      style={[styles.origin, { left, top }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.origin, plate]}>
        <PlateLayer {...part} color={CHEF_INK} drop={16} />
        <PlateLayer {...part} color={PLATE_COLORS.underside} shrink={OUTLINE} drop={16} />
        <PlateLayer {...part} color={CHEF_INK} />
        <PlateLayer {...part} color={PLATE_COLORS.rim} shrink={OUTLINE} />
        <PlateLayer {...part} color={PLATE_COLORS.wellEdge} share={WELL_SHARE} />
        <PlateLayer {...part} color={PLATE_COLORS.well} share={WELL_SHARE} shrink={2} />
      </Animated.View>
      {PLACES.map((index) => (
        <ThrownFood
          key={index}
          {...part}
          finish={finish}
          index={index}
          from={pan[index]}
          to={dish[index]}
        />
      ))}
      {!origin && <Layer drawing={BURST} scale={scale} style={burst} />}
      <Animated.View style={[styles.photo, photoStyle]}>
        <RecipePhoto
          recipeId={recipe.recipe_id}
          title={recipe.title}
          variant="card"
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

const PLACES = [0, 1, 2, 3] as const;

const styles = StyleSheet.create({
  origin: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  layer: { position: "absolute" },
  photo: { position: "absolute", overflow: "hidden" },
});
