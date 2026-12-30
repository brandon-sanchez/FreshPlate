import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import Feather from "@expo/vector-icons/Feather";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { RecipePressable } from "@/components/recipe-motion";
import { motionDuration, motionScale } from "@/constants/motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, lineHeight, radius } from "@/constants/theme";

const ON_PHOTO_FILL = "rgba(255,255,255,0.92)";
const ON_PHOTO_INK = "#1B1F1C";
const ICON_SIZE = 19;
const PILL_PADDING = 12;

const FILL_MS = 260;
const INK_MS = 120;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** The size, as a share of full size, that the fill grows from. */
const FILL_START = 0.12;
/** Half the width of the "d" in "Saved", which keeps "Save" centred without it. */
const UNSAVED_SHIFT = 4;
const POP_SPRING = { duration: 380, dampingRatio: 0.55 } as const;

type RecipeSaveButtonProps = {
  /** Whether the recipe is in the household cookbook. */
  saved: boolean;
  /** The recipe title, used in the screen reader label. */
  title: string;
  /**
   * True while a save or unsave is in flight. `onPress` waits until it ends:
   * a press made meanwhile shows at once and is passed on afterwards.
   */
  disabled: boolean;
  /** The caller flips `saved` in response, which runs the animation. */
  onPress: () => void;
  /**
   * `pill` shows the bookmark with a "Save" or "Saved" label, for the feed
   * card. `round` shows the bookmark alone in a circle, for the detail hero.
   */
  variant: "pill" | "round";
  /** Test id for the pressable. */
  testID?: string;
  /** Position within the parent, such as absolute offsets. */
  style?: StyleProp<ViewStyle>;
};

/**
 * Returns the saved state to show and a press handler that never drops a
 * press. Saves run one at a time, so a press during one is kept: the button
 * shows what was asked for, then calls `onPress` once the running save ends
 * if the answer still differs. Another press before then takes it back.
 */
function useQueuedToggle(saved: boolean, busy: boolean, onPress: () => void) {
  const [wanted, setWanted] = useState<boolean | null>(null);
  const sent = useRef(false);
  const latestPress = useRef(onPress);
  useEffect(() => {
    latestPress.current = onPress;
  }, [onPress]);

  useEffect(() => {
    if (busy || wanted === null) return;
    if (sent.current || wanted === saved) {
      sent.current = false;
      setWanted(null);
      return;
    }
    sent.current = true;
    latestPress.current();
  }, [busy, saved, wanted]);

  const shown = wanted ?? saved;
  const press = () => {
    if (!busy && wanted === null) {
      onPress();
      return;
    }
    sent.current = false;
    setWanted(!shown);
  };
  return { shown, press };
}

/**
 * Renders the bookmark toggle for a recipe. After a press that saves, the
 * accent color spreads out from the bookmark until it fills the button, and
 * the bookmark pops. Unsaving, or a save that fails, fades the color away.
 * With Reduce Motion on, only a short fade remains. Other changes to `saved`
 * show the new state at once. A press plays a light haptic tap.
 */
export default function RecipeSaveButton({
  saved,
  title,
  disabled,
  onPress,
  variant,
  testID,
  style,
}: RecipeSaveButtonProps) {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const { shown, press } = useQueuedToggle(saved, disabled, onPress);
  const progress = useSharedValue(shown ? 1 : 0);
  const fillOpacity = useSharedValue(shown ? 1 : 0);
  const fillScale = useSharedValue(1);
  const iconScale = useSharedValue(1);
  const previousShown = useRef(shown);
  const pressed = useRef(false);

  useEffect(() => {
    if (previousShown.current === shown) return;
    previousShown.current = shown;
    const target = shown ? 1 : 0;
    // A change the user didn't make here, such as the saved list loading or
    // another household member's save, shows the new state without motion.
    if (!pressed.current) {
      progress.value = target;
      fillOpacity.value = target;
      fillScale.value = 1;
      return;
    }
    // Losing the saved state again after a press is that save failing, which
    // fades like any unsave. Later changes are someone else's.
    if (!shown) pressed.current = false;
    if (reducedMotion || !shown) {
      const fade = {
        duration: reducedMotion ? motionDuration.instant : motionDuration.fast,
        easing: EASE_OUT,
        // Reanimated would otherwise drop the fade while Reduce Motion is on.
        reduceMotion: ReduceMotion.Never,
      };
      progress.value = withTiming(target, fade);
      fillOpacity.value = withTiming(target, fade);
      if (reducedMotion) fillScale.value = 1;
      return;
    }
    progress.value = withTiming(1, { duration: INK_MS });
    if (fillOpacity.value === 0) fillScale.value = FILL_START;
    fillOpacity.value = 1;
    fillScale.value = withTiming(1, { duration: FILL_MS, easing: Easing.out(Easing.cubic) });
    iconScale.value = withSequence(
      withTiming(motionScale.toggle, { duration: motionDuration.instant }),
      withSpring(1, POP_SPRING),
    );
  }, [fillOpacity, fillScale, iconScale, progress, reducedMotion, shown]);

  const round = variant === "round";
  const restingInk = round ? ON_PHOTO_INK : colors.text;
  const savedInk = colors.accentInk;

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fillOpacity.value,
    transform: [{ scale: fillScale.value }],
  }));
  const shift = round ? 0 : UNSAVED_SHIFT;
  const iconStyle = useAnimatedStyle(
    () => ({
      transform: [
        { translateX: shift * (1 - progress.value) },
        { scale: iconScale.value },
      ],
    }),
    [shift],
  );
  const outlineStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const filledStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [restingInk, savedInk]),
    transform: [{ translateX: shift * (1 - progress.value) }],
  }));
  const label = {
    fontFamily: fonts.bodyStrong,
    fontSize: fontSize.label,
    lineHeight: lineHeight.label,
  };

  return (
    <RecipePressable
      onPress={() => {
        pressed.current = true;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        press();
      }}
      accessibilityRole="button"
      accessibilityLabel={
        shown
          ? `Remove ${title} from saved recipes`
          : `Save ${title} to household cookbook`
      }
      accessibilityState={{ selected: shown, disabled: false }}
      testID={testID}
      style={[round ? styles.round : styles.pill, style]}
    >
      <View
        style={[
          styles.surface,
          { backgroundColor: round ? ON_PHOTO_FILL : colors.surface },
        ]}
      >
        <Animated.View
          style={[
            round ? styles.roundFill : pillFill(fontScale),
            { backgroundColor: colors.accent },
            fillStyle,
          ]}
        />
      </View>
      <Animated.View style={[styles.icon, iconStyle]}>
        <Animated.View style={[styles.glyph, outlineStyle]}>
          <Feather name="bookmark" size={ICON_SIZE} color={restingInk} />
        </Animated.View>
        <Animated.View style={[styles.glyph, filledStyle]}>
          <FontAwesome name="bookmark" size={ICON_SIZE} color={savedInk} />
        </Animated.View>
      </Animated.View>
      {!round && (
        <View>
          {/* Holds the width of the longer word, so nothing shifts under the
              finger when the label changes. */}
          <Text
            style={[label, styles.widest]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            Saved
          </Text>
          <Animated.Text style={[label, styles.label, labelStyle]}>
            {shown ? "Saved" : "Save"}
          </Animated.Text>
        </View>
      )}
    </RecipePressable>
  );
}

const PILL_ICON_CENTER = PILL_PADDING + ICON_SIZE / 2;
/** How far the pill's end is from the middle of the bookmark, plus a little. */
const PILL_FILL_REACH = 76;

/** A circle centred on the bookmark that covers the whole pill at full size. */
function pillFill(fontScale: number): ViewStyle {
  const reach = PILL_FILL_REACH * Math.max(1, fontScale);
  return {
    position: "absolute",
    top: "50%",
    left: PILL_ICON_CENTER - reach,
    width: reach * 2,
    height: reach * 2,
    marginTop: -reach,
    borderRadius: radius.pill,
  };
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 44,
    paddingHorizontal: PILL_PADDING,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  round: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  surface: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  roundFill: { ...StyleSheet.absoluteFillObject, borderRadius: radius.pill },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  widest: { opacity: 0 },
  label: { position: "absolute", left: 0, top: 0 },
});
