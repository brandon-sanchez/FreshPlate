import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  type SharedValue,
} from "react-native-reanimated";
import { Path, Svg } from "react-native-svg";
import { CHEF_INK } from "@/components/fridge-chef/chef-art";
import { DISHES, type DishPiece } from "@/components/fridge-chef/dish-art";
import { DOME_BACKING, DOME_LID } from "@/components/fridge-chef/dome-art";
import type { Drawing } from "@/components/fridge-chef/drawing";
import {
  Body,
  COUNTER_TOP,
  Counter,
  KITCHEN_COLORS,
  KitchenWall,
  Layer,
  type SceneFrame,
} from "@/components/fridge-chef/kitchen-scene";
import { radius } from "@/constants/theme";
import { easeOutBack, progress } from "@/lib/chef-motion";
import {
  DOME_SCALE,
  WELCOME_PLATE,
  welcomePose,
  type ArmPose,
  type WelcomePose,
} from "@/lib/welcome-motion";

const DESIGN_WIDTH = 390;
const LARGEST_SCALE = 1.5;
const COUNTER_EDGE = 34;
const LIFTED_DOME_TO_COUNTER_FRONT = 312;
const SHELF_TO_COUNTER = 365;
const SHELF_RISE = 30;
const CHEF_SCALE = 0.56;
const CHEF_LEFT = -23;
const COUNTER_ON_CHEF_GRID = 442;
const DISH_SCALE = 1.107;
const ARM_WIDTH = 26;
const HAND_RADIUS = 29;

/** Where the sign-in scene sits, and whether its wall has room for decoration. */
export type WelcomeFrame = SceneFrame & { bare: boolean };

/**
 * Fits the sign-in scene between the top of the screen and the words below
 * it. The lifted dome always stays under `topInset`.
 *
 * @param counterFront - Where the counter's dark front begins, in points.
 */
export function fitWelcomeScene(
  width: number,
  height: number,
  counterFront: number,
  topInset: number,
): WelcomeFrame {
  const scale = Math.max(
    0,
    Math.min(
      width / DESIGN_WIDTH,
      (counterFront - topInset) / LIFTED_DOME_TO_COUNTER_FRONT,
      LARGEST_SCALE,
    ),
  );
  const counterTop = counterFront - COUNTER_EDGE * scale;
  return {
    scale,
    left: (width - DESIGN_WIDTH * scale) / 2,
    top: counterTop - COUNTER_TOP * scale,
    width,
    height,
    bare: counterTop - SHELF_TO_COUNTER * scale < topInset,
  };
}

const PLATE: Drawing = {
  box: [-312, -9, 624, 64],
  svg: `<rect x="-303" y="0" width="607" height="46" rx="23" fill="#FEF6EA" stroke="${CHEF_INK}" stroke-width="15"/>`,
};

const WISP_PATH = "M0 4C-20 -22 18 -46 2 -92C32 -48 -2 -24 0 4Z";
const SOFT_EDGED_WISP: Drawing = {
  box: [-30, -110, 72, 130],
  svg: `<g fill="${KITCHEN_COLORS.steam}" stroke="${KITCHEN_COLORS.steam}" stroke-linejoin="round"><path opacity="0.18" stroke-width="18" d="${WISP_PATH}"/><path opacity="0.3" stroke-width="10" d="${WISP_PATH}"/><path opacity="0.75" stroke-width="3" d="${WISP_PATH}"/></g>`,
};
const WISPS = [-50, 0, 50] as const;

type PartProps = {
  pose: SharedValue<WelcomePose>;
  /** Points per unit of the chef's drawing grid. */
  scale: number;
};

const AnimatedPath = Animated.createAnimatedComponent(Path);
const ARM_BOX = { x: 20, y: 120, width: 560, height: 800 } as const;

function Arm({
  pose,
  scale,
  side,
}: PartProps & { side: "waving" | "serving" }) {
  const arm = useAnimatedProps(() => {
    const { shoulder, elbow, hand }: ArmPose = pose.get()[side];
    return {
      d: `M${shoulder.x} ${shoulder.y}Q${elbow.x} ${elbow.y} ${hand.x} ${hand.y}`,
    };
  });
  const shown = useAnimatedStyle(() => ({
    opacity: side === "waving" || pose.get().reach > 0.02 ? 1 : 0,
  }));
  return (
    <Animated.View style={[styles.fill, shown]}>
      <Svg
        width={ARM_BOX.width * scale}
        height={ARM_BOX.height * scale}
        viewBox={`${ARM_BOX.x} ${ARM_BOX.y} ${ARM_BOX.width} ${ARM_BOX.height}`}
        style={[
          styles.fill,
          { left: ARM_BOX.x * scale, top: ARM_BOX.y * scale },
        ]}
      >
        <AnimatedPath
          animatedProps={arm}
          fill="none"
          stroke={CHEF_INK}
          strokeWidth={ARM_WIDTH}
          strokeLinecap="round"
        />
      </Svg>
      <Hand pose={pose} scale={scale} side={side} shownFrom={0} />
    </Animated.View>
  );
}

function Hand({
  pose,
  scale,
  side,
  shownFrom,
}: PartProps & {
  side: "waving" | "serving";
  /** The least `reach` that shows the hand. */
  shownFrom: number;
}) {
  const size = HAND_RADIUS * 2 * scale;
  const style = useAnimatedStyle(() => {
    const now = pose.get();
    const { x, y } = now[side].hand;
    return {
      opacity: now.reach >= shownFrom ? 1 : 0,
      transform: [{ translateX: x * scale }, { translateY: y * scale }],
    };
  });
  return (
    <Animated.View
      style={[
        styles.hand,
        { left: -size / 2, top: -size / 2, width: size, height: size },
        style,
      ]}
    />
  );
}

function Piece({
  pose,
  scale,
  piece: { drawing, x, y, rotate, size },
  dish,
  index,
}: PartProps & { piece: DishPiece; dish: number; index: number }) {
  const style = useAnimatedStyle(() => {
    const now = pose.get();
    const late = index * 0.14;
    const popped = easeOutBack(progress(now.served * (1 + late) - late, 0, 1));
    const spread = 0.6 + 0.4 * popped;
    return {
      opacity: now.dish % DISHES.length === dish ? progress(popped, 0, 1 / 3) : 0,
      transform: [
        { translateX: (WELCOME_PLATE.x + x * DISH_SCALE * spread) * scale },
        {
          translateY:
            (WELCOME_PLATE.y + y * DISH_SCALE * (0.5 + 0.5 * popped)) * scale,
        },
        { rotate: `${rotate + (1 - popped) * 20}deg` },
        { scale: spread },
      ],
    };
  });
  return (
    <Layer drawing={drawing} scale={scale * DISH_SCALE * size} style={style} />
  );
}

function Steam({
  seconds,
  pose,
  scale,
  index,
}: PartProps & { seconds: SharedValue<number>; index: number }) {
  const style = useAnimatedStyle(() => {
    const t = seconds.get();
    const life = (t * 0.26 + index * 0.618) % 1;
    return {
      opacity: pose.get().steam * Math.sin(Math.PI * life) ** 0.7 * 0.9,
      transform: [
        { translateX: (WELCOME_PLATE.x + WISPS[index]) * scale },
        { translateY: (WELCOME_PLATE.y - 60 - life * 80) * scale },
        { rotate: `${Math.sin(t * 1.1 + index * 2.1) * 7}deg` },
        { scaleX: (index % 2 ? -1 : 1) * (0.8 + life * 0.7) },
        { scaleY: 0.8 + life * 0.35 },
      ],
    };
  });
  return <Layer drawing={SOFT_EDGED_WISP} scale={scale} style={style} />;
}

function Dome({ pose, scale }: PartProps) {
  const style = useAnimatedStyle(() => {
    const { x, y, rotate, squash } = pose.get().dome;
    return {
      transform: [
        { translateX: x * scale },
        { translateY: y * scale },
        { rotate: `${rotate}deg` },
        { scaleX: 1 + squash },
        { scaleY: 1 - squash },
      ],
    };
  });
  return (
    <>
      <Layer drawing={DOME_BACKING} scale={scale * DOME_SCALE} style={style} />
      <Layer drawing={DOME_LID} scale={scale * DOME_SCALE} style={style} />
    </>
  );
}

/** Props for {@link WelcomeScene}. */
export type WelcomeSceneProps = {
  /** Seconds since the scene opened. */
  seconds: SharedValue<number>;
  /** How far into an apology the chef is, from 0 to 1. */
  sorry: SharedValue<number>;
  frame: WelcomeFrame;
};

/**
 * Draws the fridge chef waving and lifting the logo's dome off a dish, with a
 * different dish each round. It is a picture only, so screen readers skip it.
 */
export default function WelcomeScene({
  seconds,
  sorry,
  frame,
}: WelcomeSceneProps) {
  const scale = frame.scale * CHEF_SCALE;
  const pose = useDerivedValue(() => welcomePose(seconds.get(), sorry.get()));
  const body = useDerivedValue(() => pose.get().body);
  const lean = useAnimatedStyle(() => ({
    transform: [{ rotate: `${pose.get().lean}deg` }],
  }));
  const part = { pose, scale };
  const chefPlace = {
    left: frame.left + CHEF_LEFT * frame.scale,
    top: frame.top + COUNTER_TOP * frame.scale - COUNTER_ON_CHEF_GRID * scale,
  };
  return (
    <View
      style={styles.scene}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <KitchenWall
        seconds={seconds}
        frame={frame}
        shelfRise={SHELF_RISE}
        bare={frame.bare}
      />
      <View style={[styles.origin, chefPlace]}>
        <Arm {...part} side="waving" />
        <Animated.View
          style={[
            styles.fill,
            { transformOrigin: [260 * scale, 516 * scale, 0] },
            lean,
          ]}
        >
          <Body pose={body} scale={scale} />
        </Animated.View>
      </View>
      <Counter frame={frame} edge={COUNTER_EDGE} />
      <View style={[styles.origin, chefPlace]}>
        <Arm {...part} side="serving" />
        <View
          style={[
            styles.origin,
            { left: WELCOME_PLATE.x * scale, top: WELCOME_PLATE.y * scale },
          ]}
        >
          <Layer drawing={PLATE} scale={scale * DOME_SCALE} />
        </View>
        {DISHES.map((pieces, dish) =>
          pieces.map((piece, index) => (
            <Piece
              key={`${dish}-${index}`}
              {...part}
              piece={piece}
              dish={dish}
              index={index}
            />
          )),
        )}
        {WISPS.map((offset, index) => (
          <Steam key={offset} {...part} seconds={seconds} index={index} />
        ))}
        <Dome {...part} />
        <Hand {...part} side="serving" shownFrom={0.93} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0 },
  scene: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  origin: { position: "absolute", width: 0, height: 0 },
  hand: {
    position: "absolute",
    borderRadius: radius.pill,
    backgroundColor: CHEF_INK,
  },
});
