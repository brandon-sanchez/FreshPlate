import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { router, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DOME_BACKING,
  DOME_LID,
  DOME_PLATE,
  LOGO_DARK,
} from "@/components/fridge-chef/dome-art";
import KitchenScene, {
  KITCHEN_COLORS,
  Layer,
  counterFrontTop,
  fitScene,
} from "@/components/fridge-chef/kitchen-scene";
import {
  DEFAULT_PHOTO,
  measurePhotoFrame,
} from "@/components/fridge-chef/photo-frame";
import Serving from "@/components/fridge-chef/serving";
import { tabBarTop } from "@/components/glass-tab-bar";
import { fontSize, lineHeight, radius } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { useWaitClock } from "@/hooks/useWaitClock";
import {
  AWAY_MARGIN,
  AWAY_SIZE,
  COVER_S,
  FAILED_LABEL_S,
  LABEL_END,
  LARGEST_TEXT,
  LIFT_S,
  SHRINK_S,
  awayWindow,
  labelLayout,
} from "@/lib/away-motion";
import {
  easeInOut,
  easeOut,
  mix,
  progress,
  settle,
  tossesBy,
} from "@/lib/chef-motion";
import { ENDING_OVER_S } from "@/lib/fail-motion";
import { PLATE, SERVE_S } from "@/lib/serve-motion";
import { dishOf } from "@/lib/wait-plan";
import { useRecipeWaitStore, type RecipeWaitState } from "@/stores/recipeWait";

const ABOVE_TAB_BAR = 12;
const SERVED_VIEW_ENDS = SERVE_S.grows - 0.16;
const LOGO = { x: 34, y: 50, scale: 0.078 } as const;

function useSelectedTab() {
  const [group, tab] = useSegments() as string[];
  const [onRecipes, setOnRecipes] = useState(tab === "recipes");
  const covered = group !== "(tabs)";
  const now = covered ? onRecipes : tab === "recipes";
  if (now !== onRecipes) setOnRecipes(now);
  return { onRecipes: now, covered };
}

/**
 * Shows the wait for recipes as a small round window while the cook is on
 * another tab. It opens into a label once the recipes are ready or have
 * failed. Renders nothing without a wait.
 *
 * Place it after the tabs in a view that fills the screen.
 */
export default function AwayChef() {
  const wait = useRecipeWaitStore((store) => store.wait);
  const { onRecipes, covered } = useSelectedTab();
  const [shown, setShown] = useState(!onRecipes);
  if (!onRecipes && !shown) setShown(true);
  if (onRecipes && shown && !wait) setShown(false);

  const seeRecipes = useEffectEvent(() => {
    if (onRecipes && wait?.ending?.kind === "served") {
      useRecipeWaitStore.getState().clear(wait.startedAt);
    }
  });
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (wasCovered.current && !covered) seeRecipes();
    wasCovered.current = covered;
  }, [covered]);

  if (!wait || !shown) return null;
  return (
    <AwayWait wait={wait} onRecipes={onRecipes} onGone={() => setShown(false)} />
  );
}

type AwayWaitProps = {
  wait: RecipeWaitState;
  onRecipes: boolean;
  onGone: () => void;
};

function AwayWait({ wait, onRecipes, onGone }: AwayWaitProps) {
  const { startedAt, steps, ending } = wait;
  const { width, height, fontScale } = useWindowDimensions();
  const readyWidth = labelLayout("ready", fontScale).width;
  const failedWidth = labelLayout("failed", fontScale).width;
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const frame = useMemo(() => fitScene(width, height), [width, height]);
  const bottom = tabBarTop(insets.bottom) + ABOVE_TAB_BAR;
  const screen = {
    width,
    height,
    bottom,
    sceneScale: frame.scale,
    sceneLeft: frame.left,
    sceneTop: frame.top,
  };
  const { seconds, tosses } = useWaitClock({
    startedAt,
    running: true,
    reducedMotion,
  });
  const shownToss = ending ? tossesBy(ending.at) : tosses;
  const { pan } = steps[Math.min(shownToss, steps.length - 1)];
  const endsAt = useSharedValue(Infinity);
  const small = useSharedValue(reducedMotion ? 1 : 0);
  const photo = useSharedValue(DEFAULT_PHOTO);
  const lift = useSharedValue(0);
  const [stage, setStage] = useState<"scene" | "both" | "label">("scene");
  const [opening, setOpening] = useState(false);
  const served = ending?.kind === "served" ? ending : null;
  const failed = ending?.kind === "failed" ? ending : null;
  const sinceEnd = useDerivedValue(() => seconds.get() - endsAt.get());
  const opened = useDerivedValue(() => SERVE_S.grows - LIFT_S + lift.get());
  const serving = useDerivedValue(() =>
    served ? Math.min(sinceEnd.get(), SERVED_VIEW_ENDS) : -1,
  );
  const sinceLanding = useDerivedValue(() =>
    served ? sinceEnd.get() - SERVE_S.lands : -1,
  );

  useEffect(() => {
    const isOver =
      reducedMotion || (ending?.kind === "failed" && ending.alreadyShown);
    endsAt.set(isOver && ending ? -ENDING_OVER_S : (ending?.at ?? Infinity));
    if (ending?.kind !== "served") {
      setStage("scene");
      setOpening(false);
      lift.set(0);
      return;
    }
    const landsIn = reducedMotion
      ? -ENDING_OVER_S
      : ending.at + SERVE_S.lands - (Date.now() - startedAt) / 1000;
    const timers = [
      setTimeout(() => setStage("both"), (landsIn + COVER_S.takesOver) * 1000),
      setTimeout(() => setStage("label"), (landsIn + COVER_S.opens) * 1000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [ending, endsAt, lift, reducedMotion, startedAt]);

  const leave = useEffectEvent(onGone);
  const arrive = useEffectEvent(() => {
    if (opening) return 0;
    if (!served && !reducedMotion) return SHRINK_S;
    if (served) useRecipeWaitStore.getState().clear(startedAt);
    onGone();
    return 0;
  });
  useEffect(() => {
    small.set(
      withTiming(onRecipes ? 0 : 1, {
        duration: SHRINK_S * 1000,
        easing: Easing.inOut(Easing.cubic),
      }),
    );
    if (!onRecipes) return;
    const stays = arrive();
    if (stays === 0) return;
    const timer = setTimeout(leave, stays * 1000);
    return () => clearTimeout(timer);
  }, [onRecipes, small]);

  const openRecipes = () => router.navigate("/(tabs)/recipes");
  const openServed = () => {
    if (!served || opening) return;
    if (reducedMotion) {
      openRecipes();
      return;
    }
    setOpening(true);
    const grows = SERVE_S.done - SERVE_S.grows;
    const total = LIFT_S + grows;
    lift.set(
      withTiming(total, { duration: total * 1000, easing: Easing.linear }),
    );
    setTimeout(() => {
      openRecipes();
      requestAnimationFrame(() =>
        measurePhotoFrame(served.photoRef, frame, (place) => photo.set(place)),
      );
    }, LIFT_S * 1000 - 60);
    setTimeout(() => {
      useRecipeWaitStore.getState().clear(startedAt);
      onGone();
    }, total * 1000);
  };

  const place = useDerivedValue(() =>
    awayWindow(small.get(), served ? sinceEnd.get() : -1, screen),
  );
  const aside = useDerivedValue(
    () =>
      (failed
        ? easeInOut(
            progress(sinceEnd.get(), FAILED_LABEL_S, FAILED_LABEL_S + 0.45),
          )
        : 0) * small.get(),
  );
  const windowStyle = useAnimatedStyle(() => {
    const now = place.get();
    const shift = aside.get() * (failedWidth - AWAY_SIZE.circle);
    return {
      left: now.left - shift,
      top: now.top,
      width: now.width,
      height: now.height,
      borderRadius: now.corner,
    };
  });
  const sceneStyle = useAnimatedStyle(() => {
    const { sceneX, sceneY, sceneScale } = place.get();
    return {
      transform: [
        { translateX: sceneX },
        { translateY: sceneY },
        { scale: sceneScale },
      ],
    };
  });
  const counterStyle = useAnimatedStyle(() => ({
    opacity: progress(small.get(), 0.45, 0.95),
  }));
  const ring = useAnimatedStyle(() => ({
    opacity:
      progress(small.get(), 0.85, 1) *
      (1 - progress(sinceLanding.get(), 0.5, 0.88)),
  }));

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {failed && (
        <FailedLabel
          aside={aside}
          bottom={bottom}
          onRetry={failed.retry}
        />
      )}
      {stage !== "label" && (
        <Animated.View style={[styles.window, windowStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              failed
                ? "Recipes didn’t load. Go to Recipes"
                : "Cooking up recipes. Go back to the chef"
            }
            onPress={served && stage === "both" ? openServed : openRecipes}
            style={StyleSheet.absoluteFill}
          >
            <Animated.View
              pointerEvents="none"
              style={[styles.scene, { width, height }, sceneStyle]}
            >
              <KitchenScene
                seconds={seconds}
                ending={failed ? "failed" : "served"}
                endsAt={endsAt}
                pan={pan}
                frame={frame}
              />
              <Animated.View
                style={[
                  styles.counter,
                  { top: counterFrontTop(frame) - 8 * frame.scale },
                  counterStyle,
                ]}
              />
              {served && (
                <>
                  <Serving
                    finish={serving}
                    frame={frame}
                    pan={pan}
                    dish={dishOf(served.recipe) ?? pan}
                    recipe={served.recipe}
                    photo={photo}
                  />
                  <View
                    style={[styles.origin, { left: frame.left, top: frame.top }]}
                  >
                    <Cover since={sinceLanding} scale={frame.scale} />
                  </View>
                </>
              )}
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.ring, ring]} />
          </Pressable>
        </Animated.View>
      )}
      {served && stage !== "scene" && (
        <ReadyLabel
          since={sinceLanding}
          lift={lift}
          bottom={bottom}
          onPress={openServed}
        />
      )}
      {served && opening && (
        <Serving
          finish={opened}
          frame={frame}
          pan={pan}
          dish={dishOf(served.recipe) ?? pan}
          recipe={served.recipe}
          photo={photo}
          origin={{
            x:
              (width - AWAY_MARGIN - readyWidth + LOGO.x - frame.left) /
              frame.scale,
            y:
              (height - bottom - AWAY_SIZE.plate + LOGO.y - frame.top) /
              frame.scale,
            radius: (PLATE.radius * 0.39) / frame.scale,
            enterX: 0,
          }}
        />
      )}
      {served && stage !== "scene" && (
        <Lid since={sinceLanding} lift={lift} bottom={bottom} />
      )}
    </View>
  );
}

const COVER_SCALE = 0.226;

function Cover({ since, scale }: { since: SharedValue<number>; scale: number }) {
  const style = useAnimatedStyle(() => {
    const t = since.get();
    const fall = progress(t, COVER_S.drops, COVER_S.closes) ** 2;
    const bounce = settle(t - COVER_S.closes, 3, 9) * 10;
    return {
      opacity: t >= 0 ? 1 : 0,
      transform: [
        { translateX: PLATE.x * scale },
        { translateY: (PLATE.y + 1 - (1 - fall) * 330 + bounce) * scale },
        { rotate: `${(1 - progress(t, 0, COVER_S.closes)) * -16}deg` },
      ],
    };
  });
  return (
    <>
      <Layer drawing={DOME_BACKING} scale={scale * COVER_SCALE} style={style} />
      <Layer drawing={DOME_LID} scale={scale * COVER_SCALE} style={style} />
    </>
  );
}

type ReadyLabelProps = {
  /** Seconds since the recipes' food landed. */
  since: SharedValue<number>;
  /** Seconds since the label was pressed. */
  lift: SharedValue<number>;
  /** How far the label's bottom edge is above the screen's, in points. */
  bottom: number;
};

function labelAt(t: number, openWidth: number) {
  "worklet";
  const open = easeOut(progress(t, COVER_S.opens, COVER_S.isOpen));
  const hop = progress(t, COVER_S.takesOver + 0.12, COVER_S.takesOver + 0.62);
  return {
    open,
    width: mix(AWAY_SIZE.plate, openWidth, open),
    hop: Math.abs(Math.sin(hop * Math.PI)) * (1 - hop) * 10,
  };
}

function ReadyLabel({
  since,
  lift,
  bottom,
  onPress,
}: ReadyLabelProps & { onPress: () => void }) {
  const { fonts } = useTheme();
  const { fontScale } = useWindowDimensions();
  const open = labelLayout("ready", fontScale);
  const box = useAnimatedStyle(() => {
    const t = since.get();
    const { width, hop } = labelAt(t, open.width);
    return {
      width,
      opacity:
        progress(t, COVER_S.takesOver, COVER_S.takesOver + 0.14) *
        (1 - progress(lift.get(), LIFT_S * 0.6, LIFT_S + 0.1)),
      transform: [{ translateY: -hop }],
    };
  });
  const words = useAnimatedStyle(() => ({
    opacity: progress(labelAt(since.get(), open.width).open, 0.9, 1),
  }));
  return (
    <Animated.View style={[styles.label, { bottom }, box]}>
      <Pressable
        testID="recipes-ready"
        accessibilityRole="button"
        accessibilityLabel="Your recipes are ready. See them"
        onPress={onPress}
        style={styles.labelPress}
      >
        <View style={[styles.origin, { left: LOGO.x, top: LOGO.y }]}>
          <Layer drawing={DOME_PLATE} scale={LOGO.scale} />
        </View>
        <Animated.View
          style={[
            styles.labelWords,
            { left: open.textStart, width: open.textWidth },
            words,
          ]}
        >
          <LabelText title="Your recipes are ready" action="See them" fonts={fonts} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function Lid({ since, lift, bottom }: ReadyLabelProps) {
  const { fontScale } = useWindowDimensions();
  const openWidth = labelLayout("ready", fontScale).width;
  const style = useAnimatedStyle(() => {
    const t = since.get();
    const { width, hop } = labelAt(t, openWidth);
    const lifted = easeOut(progress(lift.get(), 0, LIFT_S));
    return {
      right: AWAY_MARGIN + width - LOGO.x,
      opacity:
        progress(t, COVER_S.takesOver, COVER_S.takesOver + 0.14) *
        (1 - progress(lift.get(), LIFT_S, LIFT_S + 0.2)),
      transform: [
        { translateX: lifted * 96 * LOGO.scale },
        { translateY: -hop - lifted * 330 * LOGO.scale },
        { rotate: `${lifted * 27}deg` },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.origin,
        { bottom: bottom + AWAY_SIZE.plate - LOGO.y },
        style,
      ]}
    >
      <Layer drawing={DOME_LID} scale={LOGO.scale} />
    </Animated.View>
  );
}

function FailedLabel({
  aside,
  bottom,
  onRetry,
}: {
  /** 0 behind the circle, 1 fully open. */
  aside: SharedValue<number>;
  bottom: number;
  onRetry: () => void;
}) {
  const { fonts } = useTheme();
  const { fontScale } = useWindowDimensions();
  const open = labelLayout("failed", fontScale);
  const box = useAnimatedStyle(() => ({
    width: mix(AWAY_SIZE.circle, open.width, aside.get()),
    opacity: aside.get() > 0 ? 1 : 0,
  }));
  const words = useAnimatedStyle(() => ({
    opacity: progress(aside.get(), 0.5, 0.95),
  }));
  return (
    <Animated.View
      style={[styles.label, { bottom, height: AWAY_SIZE.circle }, box]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try again"
        onPress={onRetry}
        style={styles.labelPress}
      >
        <Animated.View
          style={[
            styles.labelWords,
            { right: LABEL_END, width: open.textWidth },
            words,
          ]}
        >
          <LabelText
            title="Recipes didn’t load"
            action="Try again"
            fonts={fonts}
          />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function LabelText({
  title,
  action,
  fonts,
}: {
  title: string;
  action: string;
  fonts: ReturnType<typeof useTheme>["fonts"];
}) {
  return (
    <>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={[styles.labelTitle, { fontFamily: fonts.bodyStrong }]}
      >
        {title}
      </Text>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={[styles.labelAction, { fontFamily: fonts.bodyStrong }]}
      >
        {action}
      </Text>
    </>
  );
}

const SHADOW = "0 8px 24px rgba(0,0,0,0.28)";

const styles = StyleSheet.create({
  origin: { position: "absolute", width: 0, height: 0 },
  window: {
    position: "absolute",
    overflow: "hidden",
    backgroundColor: LOGO_DARK,
    boxShadow: SHADOW,
  },
  scene: {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "top left",
  },
  counter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: KITCHEN_COLORS.counterEdge,
  },
  ring: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  label: {
    position: "absolute",
    right: AWAY_MARGIN,
    height: AWAY_SIZE.plate,
    borderRadius: radius.pill,
    backgroundColor: LOGO_DARK,
    boxShadow: SHADOW,
  },
  labelPress: { flex: 1, overflow: "hidden", borderRadius: radius.pill },
  labelWords: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  labelTitle: {
    color: "#FFFFFF",
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
  },
  labelAction: {
    color: KITCHEN_COLORS.wall,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
  },
});
