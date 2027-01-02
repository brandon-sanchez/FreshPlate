import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  type SharedValue,
} from "react-native-reanimated";
import { Defs, Path, Pattern, Rect, Svg } from "react-native-svg";
import {
  CHEF_ART,
  CHEF_FACES,
  CHEF_INK,
  type ChefFace,
} from "@/components/fridge-chef/chef-art";
import { Artwork, type Drawing } from "@/components/fridge-chef/drawing";
import { FOOD_ART, type FoodArt } from "@/components/fridge-chef/food-art";
import { radius } from "@/constants/theme";
import {
  INTRO_S,
  PAN,
  PAN_PLACES,
  SHOULDERS,
  foodInPan,
  panGrip,
  type ChefPose,
  type PanPlace,
} from "@/lib/chef-motion";
import { FAIL_S, failingPose, fallingLeaf } from "@/lib/fail-motion";
import { SERVE_S, servingPose } from "@/lib/serve-motion";

/** The kitchen's own colors, the same in light and dark mode. */
export const KITCHEN_COLORS = {
  wall: "#C9EB92",
  tileLine: "#BBDF81",
  counter: "#1D211D",
  counterEdge: "#98A68A",
  steam: "#FFFFFF",
} as const;

const DESIGN_PHONE = { width: 390, height: 844 } as const;
/** How far below the scene's top the counter starts, in design points. */
export const COUNTER_TOP = 475;
const COUNTER_EDGE = 54;
/** Where the chef's drawing grid starts in the design, and its size there. */
export const CHEF_GRID = { x: 84, y: 226, scale: 0.53 } as const;
const SHORTEST_SCENE = 700;
const LARGEST_SCALE = 1.5;
const TILE = { width: 78, height: 62 } as const;
const ARM_BOX = { x: -40, y: 180, width: 600, height: 380 } as const;
const HAND_RADIUS = 29;
const ARM_WIDTH = 26;
const STEAM = [-50, 2, 54] as const;

/** Where the scene sits in a view of some size. */
export type SceneFrame = {
  /** Points per design point. */
  scale: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Fits the scene to a view. It fills the width, keeps the chef and counter in
 * view on short screens, and stops growing on tablets.
 */
export function fitScene(width: number, height: number): SceneFrame {
  const scale = Math.min(
    width / DESIGN_PHONE.width,
    height / SHORTEST_SCENE,
    LARGEST_SCALE,
  );
  return {
    scale,
    left: (width - DESIGN_PHONE.width * scale) / 2,
    top: (height - DESIGN_PHONE.height * scale) / 2,
    width,
    height,
  };
}

/** Returns how far below the view's top the counter's front begins, in points. */
export function counterFrontTop({ scale, top }: SceneFrame): number {
  return top + (COUNTER_TOP + COUNTER_EDGE) * scale;
}

/** Props for {@link Layer}. */
export type LayerProps = {
  drawing: Drawing;
  /** Points per grid unit. */
  scale: number;
  /** Animated style that moves the drawing's 0,0 point, in points. */
  style?: React.ComponentProps<typeof Animated.View>["style"];
};

/** Places a drawing so that transforms turn and scale it around its 0,0 point. */
export const Layer = memo(function Layer({ drawing, scale, style }: LayerProps) {
  const [x, y] = drawing.box;
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: x * scale,
          top: y * scale,
          transformOrigin: [-x * scale, -y * scale, 0],
        },
        style,
      ]}
    >
      <Artwork drawing={drawing} scale={scale} />
    </Animated.View>
  );
});

type PartProps = { pose: SharedValue<ChefPose>; scale: number };

/** The parts of a {@link ChefPose} that move the chef's body. */
export type BodyPose = Pick<
  ChefPose,
  "face" | "bob" | "rise" | "eyesOpen" | "hatTilt"
>;

type BodyProps = {
  pose: Pick<SharedValue<BodyPose>, "get">;
  /** Points per unit of the chef's drawing grid. */
  scale: number;
};

function Face({ pose, scale, face }: BodyProps & { face: ChefFace }) {
  const { features, eyes } = CHEF_FACES[face];
  const shown = useAnimatedStyle(() => ({
    opacity: pose.get().face === face ? 1 : 0,
  }));
  const blink = useAnimatedStyle(() => ({
    opacity: pose.get().face === face ? 1 : 0,
    transform: [
      { translateY: 250 * scale * (1 - pose.get().eyesOpen) },
      { scaleY: pose.get().eyesOpen },
    ],
  }));
  return (
    <>
      <Layer drawing={features} scale={scale} style={shown} />
      {eyes && <Layer drawing={eyes} scale={scale} style={blink} />}
    </>
  );
}

const FACES = Object.keys(CHEF_FACES) as ChefFace[];

/** Draws the chef without arms. Its 0,0 point is the corner of the chef's drawing grid. */
export function Body({ pose, scale }: BodyProps) {
  const body = useAnimatedStyle(() => {
    const { bob, rise } = pose.get();
    const squash = bob * 0.0016;
    return {
      transform: [
        { translateY: (rise + bob * 0.5) * scale },
        { scaleX: 1 + squash },
        { scaleY: 1 - squash * 1.6 },
      ],
    };
  });
  const hat = useAnimatedStyle(() => {
    const { bob, hatTilt } = pose.get();
    return {
      transform: [
        { translateX: 262 * scale },
        { translateY: (172 - Math.max(0, -bob) * 0.5) * scale },
        { rotate: `${hatTilt}deg` },
        { translateX: -262 * scale },
        { translateY: -172 * scale },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.fill,
        { transformOrigin: [260 * scale, 516 * scale, 0] },
        body,
      ]}
    >
      <Layer drawing={CHEF_ART.body} scale={scale} />
      {FACES.map((face) => (
        <Face key={face} pose={pose} scale={scale} face={face} />
      ))}
      <Layer drawing={CHEF_ART.hat} scale={scale} style={hat} />
    </Animated.View>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

function Arm({ pose, scale, side }: PartProps & { side: "left" | "right" }) {
  const arm = useAnimatedProps(() => {
    const now = pose.get();
    const drop = now.rise + now.bob * 0.4;
    const shoulder = SHOULDERS[side];
    const hand = side === "left" ? now.spatula : panGrip(now);
    const elbow =
      side === "left"
        ? { x: 64, y: Math.max(hand.y, 300) + 50 }
        : { x: 470, y: Math.min(hand.y - 20, 370) + drop };
    const handY = side === "left" ? hand.y + now.rise : hand.y;
    return {
      d: `M${shoulder.x} ${shoulder.y + drop}Q${elbow.x} ${elbow.y} ${hand.x} ${handY}`,
    };
  });
  const shown = useAnimatedStyle(() => ({ opacity: pose.get().armsShown }));
  const hand = useAnimatedStyle(() => {
    const now = pose.get();
    const { x, y } = side === "left" ? now.spatula : panGrip(now);
    return {
      transform: [
        { translateX: x * scale },
        { translateY: (side === "left" ? y + now.rise : y) * scale },
      ],
    };
  });
  const size = HAND_RADIUS * 2 * scale;
  return (
    <Animated.View style={[styles.fill, shown]}>
      <Svg
        width={ARM_BOX.width * scale}
        height={ARM_BOX.height * scale}
        viewBox={`${ARM_BOX.x} ${ARM_BOX.y} ${ARM_BOX.width} ${ARM_BOX.height}`}
        style={{
          position: "absolute",
          left: ARM_BOX.x * scale,
          top: ARM_BOX.y * scale,
        }}
      >
        <AnimatedPath
          animatedProps={arm}
          fill="none"
          stroke={CHEF_INK}
          strokeWidth={ARM_WIDTH}
          strokeLinecap="round"
        />
      </Svg>
      <Animated.View
        style={[
          styles.hand,
          { left: -size / 2, top: -size / 2, width: size, height: size },
          hand,
        ]}
      />
    </Animated.View>
  );
}

function Spatula({ pose, scale }: PartProps) {
  const style = useAnimatedStyle(() => {
    const { spatula, rise, armsShown } = pose.get();
    return {
      opacity: armsShown,
      transform: [
        { translateX: spatula.x * scale },
        { translateY: (spatula.y + rise) * scale },
        { rotate: `${spatula.rotate}deg` },
      ],
    };
  });
  return <Layer drawing={CHEF_ART.spatula} scale={scale} style={style} />;
}

function usePanStyle(pose: SharedValue<ChefPose>, scale: number) {
  return useAnimatedStyle(() => {
    const { pan } = pose.get();
    return {
      transform: [
        { translateX: pan.x * scale },
        { translateY: pan.y * scale },
        { rotate: `${pan.rotate}deg` },
      ],
    };
  });
}

type FoodProps = PartProps & {
  seconds: SharedValue<number>;
  endsAt: SharedValue<number>;
  /** Seconds after `endsAt` when the pan is empty. */
  emptyAfter: number;
  art: FoodArt;
  place: PanPlace;
  index: number;
};

function Food({
  seconds,
  endsAt,
  emptyAfter,
  pose,
  scale,
  art,
  place,
  index,
}: FoodProps) {
  const style = useAnimatedStyle(() => {
    const { x, y, rotate, shown } = foodInPan(
      seconds.get(),
      pose.get(),
      place,
      index,
    );
    return {
      opacity: shown && seconds.get() - endsAt.get() < emptyAfter ? 1 : 0,
      transform: [
        { translateX: x * scale },
        { translateY: y * scale },
        { rotate: `${rotate}deg` },
        { scale: place.size },
      ],
    };
  });
  return <Layer drawing={FOOD_ART[art]} scale={scale} style={style} />;
}

const STEAM_DRAWING: Drawing = {
  box: [-18, -60, 36, 66],
  svg: `<path fill="none" stroke="${KITCHEN_COLORS.steam}" stroke-width="9" stroke-linecap="round" d="M0 0C-16 -18 16 -34 0 -54"/>`,
};

function Steam({
  seconds,
  endsAt,
  pose,
  scale,
  index,
}: PartProps & {
  seconds: SharedValue<number>;
  endsAt: SharedValue<number>;
  index: number;
}) {
  const style = useAnimatedStyle(() => {
    const t = seconds.get();
    const life = (t * 0.55 + index * 0.37) % 1;
    const strength = pose.get().tossTime < 0 ? 0.9 : 0.35;
    return {
      opacity:
        t > INTRO_S - 0.3 && t < endsAt.get()
          ? Math.sin(Math.PI * life) * strength
          : 0,
      transform: [
        { translateX: (PAN.x + STEAM[index]) * scale },
        { translateY: (PAN.y - 34 - life * 62) * scale },
        { scale: 0.8 + life * 0.4 },
      ],
    };
  });
  return <Layer drawing={STEAM_DRAWING} scale={scale} style={style} />;
}

const LEAF_SIZE = 0.5;

function Leaf({
  seconds,
  endsAt,
  pose,
  scale,
}: PartProps & { seconds: SharedValue<number>; endsAt: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const { x, y, rotate, shown } = fallingLeaf(
      seconds.get() - endsAt.get(),
      pose.get().bob,
    );
    return {
      opacity: shown ? 1 : 0,
      transform: [
        { translateX: x * scale },
        { translateY: y * scale },
        { rotate: `${rotate}deg` },
        { scale: LEAF_SIZE },
      ],
    };
  });
  return <Layer drawing={FOOD_ART.greens} scale={scale} style={style} />;
}

const SHELF_INK = `stroke="${CHEF_INK}" stroke-linecap="round" stroke-linejoin="round"`;

const RAIL: Drawing = {
  box: [-10, 145, 120, 10],
  svg: `<path ${SHELF_INK} stroke-width="8" d="M-10 150H104"/>`,
};

const SHELF: Drawing = {
  box: [-110, 130, 120, 80],
  svg: `<g ${SHELF_INK} stroke-width="5"><path d="M-98 200H10" stroke-width="8"/><rect x="-84" y="154" width="28" height="42" rx="7" fill="#F4513C"/><rect x="-46" y="138" width="30" height="58" rx="7" fill="#FEF6EA"/><path d="M-46 154H-16"/></g>`,
};

const HANGING_TOOLS: readonly { x: number; sway: number; drawing: Drawing }[] = [
  {
    x: 26,
    sway: 3,
    drawing: {
      box: [-20, -1, 40, 75],
      svg: `<g ${SHELF_INK} stroke-width="5"><path d="M0 2V36"/><circle cy="54" r="17" fill="#FEF6EA"/></g>`,
    },
  },
  {
    x: 68,
    sway: -3,
    drawing: {
      box: [-14, -1, 28, 76],
      svg: `<g ${SHELF_INK} stroke-width="5"><path d="M0 2V32"/><path d="M-11 32H11L7 72H-7Z" fill="#F0A355"/></g>`,
    },
  },
];

function HangingTool({
  seconds,
  scale,
  tool: { x, sway, drawing },
}: {
  seconds: SharedValue<number>;
  scale: number;
  tool: (typeof HANGING_TOOLS)[number];
}) {
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x * scale },
      { translateY: 150 * scale },
      { rotate: `${Math.sin(seconds.get() * 1.7) * sway}deg` },
    ],
  }));
  return <Layer drawing={drawing} scale={scale} style={style} />;
}

const Tiles = memo(function Tiles({ frame }: { frame: SceneFrame }) {
  const { scale, left, top, width, height } = frame;
  const tileWidth = TILE.width * scale;
  const tileHeight = TILE.height * scale;
  return (
    <Svg width={width} height={height} style={styles.fill}>
      <Defs>
        <Pattern
          id="tiles"
          x={left + 39 * scale}
          y={top + 30 * scale}
          width={tileWidth}
          height={tileHeight}
          patternUnits="userSpaceOnUse"
        >
          <Path
            d={`M0 0H${tileWidth}M0 0V${tileHeight}`}
            stroke={KITCHEN_COLORS.tileLine}
            strokeWidth={5 * scale}
          />
        </Pattern>
      </Defs>
      <Rect width={width} height={height} fill={KITCHEN_COLORS.wall} />
      <Rect width={width} height={height} fill="url(#tiles)" />
    </Svg>
  );
});

type KitchenWallProps = {
  /** The clock that sways the hanging tools, in seconds. */
  seconds: SharedValue<number>;
  frame: SceneFrame;
  /** How far the shelf moves up from its usual place, in design points. */
  shelfRise?: number;
  /** Leaves out the tools and the shelf. */
  bare?: boolean;
};

/** Draws the tiled wall with its hanging tools and shelf. */
export function KitchenWall({
  seconds,
  frame,
  shelfRise = 0,
  bare = false,
}: KitchenWallProps) {
  const { scale, top, width } = frame;
  return (
    <>
      <Tiles frame={frame} />
      {!bare && (
        <>
          <View style={[styles.origin, { left: 0, top }]}>
            <Layer drawing={RAIL} scale={scale} />
            {HANGING_TOOLS.map((tool) => (
              <HangingTool
                key={tool.x}
                seconds={seconds}
                scale={scale}
                tool={tool}
              />
            ))}
          </View>
          <View
            style={[styles.origin, { left: width, top: top - shelfRise * scale }]}
          >
            <Layer drawing={SHELF} scale={scale} />
          </View>
        </>
      )}
    </>
  );
}

type CounterProps = {
  frame: SceneFrame;
  /** The height of the counter's edge in design points, outlines included. */
  edge?: number;
};

/** Draws the counter from its top down to the bottom of the view. */
export function Counter({ frame, edge = COUNTER_EDGE }: CounterProps) {
  const { scale, top } = frame;
  return (
    <View
      style={[
        styles.counter,
        { top: top + COUNTER_TOP * scale, borderTopWidth: 6 * scale },
      ]}
    >
      <View
        style={{
          height: (edge - 6) * scale,
          backgroundColor: KITCHEN_COLORS.counterEdge,
          borderBottomWidth: 6 * scale,
          borderColor: CHEF_INK,
        }}
      />
    </View>
  );
}

/** How a wait ends: the recipes arrived, or making them failed. */
export type WaitEnding = "served" | "failed";

/** Props for {@link KitchenScene}. */
export type KitchenSceneProps = {
  /** Seconds since the wait began. */
  seconds: SharedValue<number>;
  ending: WaitEnding;
  /** When the ending starts, on the same clock, or `Infinity` while cooking. */
  endsAt: SharedValue<number>;
  /** The food at each of the pan's four places. */
  pan: readonly (FoodArt | null)[];
  frame: SceneFrame;
};

/**
 * Draws the fridge chef cooking in a kitchen, and how the wait ends: the
 * throw onto a plate, which `Serving` draws, or an empty pan. It is a picture only, so
 * screen readers skip it.
 */
export default function KitchenScene({
  seconds,
  ending,
  endsAt,
  pan,
  frame,
}: KitchenSceneProps) {
  const scale = frame.scale * CHEF_GRID.scale;
  const pose = useDerivedValue(() => {
    const t = seconds.get();
    const f = t - endsAt.get();
    return ending === "failed" && f >= 0 ? failingPose(t, f) : servingPose(t, f);
  });
  const panStyle = usePanStyle(pose, scale);
  const part = { pose, scale };
  const chefPlace = {
    left: frame.left + CHEF_GRID.x * frame.scale,
    top: frame.top + CHEF_GRID.y * frame.scale,
  };
  return (
    <View
      style={styles.scene}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <KitchenWall seconds={seconds} frame={frame} />
      <View style={[styles.origin, chefPlace]}>
        <Body {...part} />
      </View>
      <Counter frame={frame} />
      <View style={[styles.origin, chefPlace]}>
        <View
          style={{
            position: "absolute",
            left: (PAN.x - 92) * scale,
            top: (PAN.y + 58) * scale,
            width: 184 * scale,
            height: 24 * scale,
            borderRadius: 8 * scale,
            backgroundColor: CHEF_INK,
          }}
        />
        <Layer drawing={CHEF_ART.panHandle} scale={scale} style={panStyle} />
        <Layer drawing={CHEF_ART.panBack} scale={scale} style={panStyle} />
        {STEAM.map((offset, index) => (
          <Steam
            key={offset}
            {...part}
            seconds={seconds}
            endsAt={endsAt}
            index={index}
          />
        ))}
        {PAN_PLACES.map((place, index) => {
          const art = pan[index];
          return (
            art && (
              <Food
                key={index}
                {...part}
                seconds={seconds}
                endsAt={endsAt}
                emptyAfter={ending === "failed" ? FAIL_S.gone : SERVE_S.leaves}
                art={art}
                place={place}
                index={index}
              />
            )
          );
        })}
        <Spatula {...part} />
        <Layer drawing={CHEF_ART.panFront} scale={scale} style={panStyle} />
        <Arm {...part} side="right" />
        <Arm {...part} side="left" />
      </View>
      {ending === "failed" && (
        <View style={[styles.origin, { left: frame.left, top: frame.top }]}>
          <Leaf
            pose={pose}
            scale={frame.scale}
            seconds={seconds}
            endsAt={endsAt}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0 },
  scene: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  origin: { position: "absolute", width: 0, height: 0 },
  hand: { position: "absolute", borderRadius: radius.pill, backgroundColor: CHEF_INK },
  counter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderColor: CHEF_INK,
    backgroundColor: KITCHEN_COLORS.counter,
  },
});
