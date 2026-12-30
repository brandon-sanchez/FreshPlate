import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { motionDuration, motionSpring } from "@/constants/motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import Toast, { toastStack, useToastLift, useToastStack, type StackedToast } from "@/lib/toast";
import { colors as schemes, fontSize, lineHeight, radius, spacing } from "@/constants/theme";

type UndoToastProps = {
  /** Runs after the toast hides when the user taps Undo. */
  onUndo: () => void;
};

const UNDO_WINDOW_MS = 5000;
/** Screen readers need longer to reach the Undo button. */
const SCREEN_READER_TIME_SCALE = 3;
const EDGE_MARGIN = 16;
const MAX_TOAST_WIDTH = 340;
const STACK_GAP = 12;
const MIN_HEIGHT = 56;

// How a toast sits behind a newer one.
const BEHIND_LIFT = 9;
const BEHIND_SCALE = 0.05;

const RISE = 24;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const DRAG_START = 10;
// Distances count from where the drag starts to move the toast.
const DISMISS_X = 64;
const DISMISS_Y = 28;
const FLICK_MIN_DISTANCE = 12;
/** In points per second, measured over the last move. */
const FLICK_VELOCITY = 200;
const FLICK_BACK_VELOCITY = 200;
/** A finger still for this long before it lifts isn't flicking. */
const REST_MS = 50;
const MIN_FRAME_MS = 8;
/** How far an upward drag pulls the toast, as a share of the finger's travel. */
const UPWARD_GIVE = 0.15;
/** A second tap this soon after Undo is part of the same double tap. */
const DOUBLE_TAP_MS = 400;
/** A host that opens later than this shows the toast in place. */
const ENTRANCE_WINDOW_MS = 250;

/** The screen's own color scheme, so a toast matches the cards around it. */
function useToastColors() {
  const { colorScheme } = useTheme();
  const colors = schemes[colorScheme];
  return {
    fill: colorScheme === "dark" ? colors.border : colors.surface,
    ink: colors.text,
    detail: colorScheme === "dark" ? colors.text + "BF" : colors.textMuted,
    behind:
      colorScheme === "dark"
        ? [colors.surfaceAlt, colors.surface]
        : [colors.surfaceAlt, colors.border],
    accent: colors.accent,
    crit: colors.crit,
    button: colors.accent + "2E",
    buttonPressed: colors.accent + "42",
  };
}

const ICONS = { success: "check", error: "alert-circle", info: "info" } as const;

type ToastContentProps = {
  toast: StackedToast;
  /** Whether the Undo button can take keyboard focus. */
  active: boolean;
  onUndo: () => void;
};

function ToastContent({ toast, active, onUndo }: ToastContentProps) {
  const { fonts } = useTheme();
  const palette = useToastColors();
  const { type = "success", text1, text2 } = toast;
  return (
    <>
      {type !== "undo" && (
        <Feather
          name={ICONS[type]}
          size={18}
          color={
            type === "error" ? palette.crit : type === "info" ? palette.detail : palette.accent
          }
        />
      )}
      <View style={styles.words}>
        {text1 ? (
          <Text
            numberOfLines={text2 ? 1 : 2}
            style={{
              fontFamily: fonts.bodyStrong,
              fontSize: fontSize.callout,
              lineHeight: lineHeight.callout,
              color: palette.ink,
            }}
          >
            {text1}
          </Text>
        ) : null}
        {text2 ? (
          <Text
            numberOfLines={type === "undo" ? 1 : 2}
            style={{
              fontFamily: fonts.body,
              fontSize: fontSize.label,
              lineHeight: lineHeight.label,
              color: palette.detail,
            }}
          >
            {text2}
          </Text>
        ) : null}
      </View>
      {type === "undo" && <UndoButton onPress={onUndo} focusable={active} />}
    </>
  );
}

function UndoButton({ onPress, focusable }: { onPress: () => void; focusable: boolean }) {
  const { fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const palette = useToastColors();
  return (
    <Pressable
      onPress={onPress}
      focusable={focusable}
      accessibilityRole="button"
      accessibilityLabel="Undo"
      style={({ pressed }) => [
        styles.undo,
        {
          backgroundColor: pressed ? palette.buttonPressed : palette.button,
          transform: [{ scale: pressed && !reducedMotion ? 0.97 : 1 }],
        },
      ]}
    >
      <Feather name="corner-up-left" size={16} color={palette.accent} />
      <Text
        style={{
          fontFamily: fonts.bodyStrong,
          fontSize: fontSize.callout,
          color: palette.accent,
        }}
      >
        Undo
      </Text>
    </Pressable>
  );
}

function once(run: () => void) {
  let ran = false;
  return () => {
    if (ran) return;
    ran = true;
    run();
  };
}

/**
 * Shows a success toast with an Undo button for five seconds.
 *
 * `onUndo` runs at most once.
 *
 * @param toast - The toast's text and undo action.
 * @param toast.text1 - The headline, such as "Milk tossed".
 * @param toast.text2 - An optional detail line.
 * @param toast.onUndo - Reverses the action; runs after the toast hides.
 */
export function showUndoToast({
  text1,
  text2,
  onUndo,
}: {
  text1: string;
  text2?: string;
  onUndo: () => void;
}) {
  const props: UndoToastProps = { onUndo: once(onUndo) };
  Toast.show({ type: "undo", text1, text2, props, visibilityTime: UNDO_WINDOW_MS });
}

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

type ToastCardProps = {
  toast: StackedToast;
  /** How many newer toasts sit in front of this one. */
  depth: number;
  front: boolean;
  /** Height of the front toast, which the ones behind take on. */
  frontHeight: number;
  left: number;
  width: number;
  bottom: number;
  onFrontHeight: (height: number) => void;
  onUndo: (id: number) => void;
};

function ToastCard({
  toast,
  depth,
  front,
  frontHeight,
  left,
  width,
  bottom,
  onFrontHeight,
  onUndo,
}: ToastCardProps) {
  const { id, live } = toast;
  const reducedMotion = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const palette = useToastColors();
  const [settled] = useState(() => Date.now() - toast.openedAt > ENTRANCE_WINDOW_MS);
  const entered = useSharedValue(settled ? 1 : 0);
  const behind = useSharedValue(depth);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const sideways = useSharedValue(true);
  const dragging = useSharedValue(false);
  const lastMove = useSharedValue({ at: 0, travel: 0, velocity: 0 });
  const shift = useSharedValue(0);
  const flung = useSharedValue(false);
  const dragged = useRef(false);

  useEffect(() => {
    if (!live) return;
    behind.value = reducedMotion ? depth : withSpring(depth, motionSpring.snappy);
  }, [behind, depth, live, reducedMotion]);

  // The toast glides to its new place when the tab bar or keyboard goes.
  const previousBottom = useRef(bottom);
  useEffect(() => {
    const moved = bottom - previousBottom.current;
    previousBottom.current = bottom;
    if (moved === 0 || reducedMotion) return;
    shift.value += moved;
    shift.value = withSpring(0, motionSpring.snappy);
  }, [bottom, reducedMotion, shift]);

  useEffect(() => {
    if (live) {
      entered.value = reducedMotion
        ? withTiming(1, { duration: motionDuration.instant })
        : withSpring(1, motionSpring.snappy);
      return;
    }
    const remove = () => toastStack.remove(id);
    entered.value = withTiming(
      0,
      {
        duration: reducedMotion ? motionDuration.instant : motionDuration.fast,
        easing: EASE_OUT,
      },
      (finished) => {
        if (finished) runOnJS(remove)();
      },
    );
  }, [entered, id, live, reducedMotion]);

  const canDrag = front && live;
  const pan = useMemo(() => {
    const startDrag = () => {
      dragged.current = true;
      toastStack.hold();
    };
    return Gesture.Pan()
      .enabled(canDrag)
      .activeOffsetX([-DRAG_START, DRAG_START])
      .activeOffsetY([-DRAG_START, DRAG_START])
      .onStart(() => {
        dragging.value = true;
        lastMove.value = { at: 0, travel: 0, velocity: 0 };
        runOnJS(startDrag)();
      })
      .onUpdate(({ translationX, translationY }) => {
        if (dragX.value === 0 && dragY.value === 0) {
          sideways.value = Math.abs(translationX) >= Math.abs(translationY);
        }
        const travel = sideways.value ? translationX : translationY;
        const now = performance.now();
        const { at, travel: before } = lastMove.value;
        const velocity = ((travel - before) / Math.max(now - at, MIN_FRAME_MS)) * 1000;
        lastMove.value = { at: now, travel, velocity: at === 0 ? 0 : velocity };
        if (sideways.value) dragX.value = translationX;
        else dragY.value = translationY > 0 ? translationY : translationY * UPWARD_GIVE;
      })
      .onFinalize((event, success) => {
        if (!dragging.value) return;
        dragging.value = false;
        const offset = sideways.value ? event.translationX : event.translationY;
        const rested = performance.now() - lastMove.value.at > REST_MS;
        const velocity = rested ? 0 : lastMove.value.velocity;
        const direction = Math.sign(offset);
        const speed = velocity * direction;
        const limit = sideways.value ? DISMISS_X : DISMISS_Y;
        const dismiss =
          success &&
          (sideways.value || direction > 0) &&
          speed > -FLICK_BACK_VELOCITY &&
          (Math.abs(offset) > limit ||
            (speed > FLICK_VELOCITY && Math.abs(offset) > FLICK_MIN_DISTANCE));
        if (dismiss) {
          flung.value = true;
          if (sideways.value && !reducedMotion) {
            dragX.value = withSpring(direction * windowWidth, {
              ...motionSpring.snappy,
              velocity,
            });
          }
          runOnJS(toastStack.dismiss)();
        } else {
          const back = reducedMotion
            ? withTiming(0, { duration: 0 })
            : withSpring(0, { ...motionSpring.snappy, velocity });
          if (sideways.value) dragX.value = back;
          else dragY.value = back;
          runOnJS(toastStack.release)();
        }
      });
  }, [canDrag, dragX, dragY, dragging, flung, lastMove, reducedMotion, sideways, windowWidth]);

  const shades = [palette.fill, ...palette.behind];
  const cardStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(behind.value, [0, 1, 2], shades),
    opacity: entered.value,
    transform: [
      { translateX: dragX.value },
      {
        translateY:
          dragY.value +
          shift.value +
          (reducedMotion || flung.value ? 0 : (1 - entered.value) * RISE) -
          behind.value * BEHIND_LIFT,
      },
      { scale: 1 - behind.value * BEHIND_SCALE },
    ],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, behind.value),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        testID={front ? "toast" : `toast-behind-${depth}`}
        pointerEvents={canDrag ? "auto" : "none"}
        onTouchStart={() => {
          dragged.current = false;
        }}
        aria-hidden={!front}
        onLayout={({ nativeEvent }) => {
          if (front) onFrontHeight(nativeEvent.layout.height);
        }}
        style={[
          styles.card,
          { left, bottom, width },
          !front && frontHeight > 0 && { height: frontHeight, overflow: "hidden" },
          cardStyle,
        ]}
      >
        <Animated.View style={contentStyle}>
          <Animated.View
            key={id}
            entering={id === toast.slot ? undefined : FadeIn.duration(motionDuration.fast)}
            style={styles.content}
          >
            <ToastContent
              toast={toast}
              active={canDrag}
              onUndo={() => {
                if (!dragged.current) onUndo(id);
              }}
            />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

type ToastHostProps = {
  /**
   * Points from the bottom of the screen that the toast must stay above while
   * the keyboard is closed: the top of the tab bar on tab screens, so the
   * toast never covers it, or the bottom safe-area inset elsewhere.
   */
  bottomInset: number;
};

let lastAnnounced = 0;

/**
 * Draws the toasts that {@link Toast} shows, rising from the bottom centre.
 * Undo toasts stack behind the newest one. A swipe left, right or down clears
 * all the undos, or one plain message, and they ride above the keyboard while one is open.
 *
 * Mount one under the root navigator. A `Modal` covers the root, so a screen
 * that shows toasts inside one mounts its own host there too.
 */
export function ToastHost({ bottomInset }: ToastHostProps) {
  const stack = useToastStack();
  const keyboardHeight = useKeyboardHeight();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth - EDGE_MARGIN * 2, MAX_TOAST_WIDTH);
  const left = (windowWidth - width) / 2;
  const lift = useToastLift();
  const bottom = Math.max(keyboardHeight, bottomInset + lift) + STACK_GAP;
  const [frontHeight, setFrontHeight] = useState(MIN_HEIGHT);
  const [guarding, setGuarding] = useState(false);
  const guardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(guardTimer.current);
      toastStack.release();
    },
    [],
  );

  useEffect(() => {
    if (Platform.OS === "web") return;
    const apply = (enabled: boolean) =>
      toastStack.setTimeScale(enabled ? SCREEN_READER_TIME_SCALE : 1);
    void AccessibilityInfo.isScreenReaderEnabled().then(apply);
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", apply);
    return () => subscription.remove();
  }, []);

  const live = stack.filter((toast) => toast.live);
  const front = live.at(-1) ?? stack.at(-1);
  const frontId = front?.id;
  const message = [front?.text1, front?.text2].filter(Boolean).join(". ");
  useEffect(() => {
    if (Platform.OS !== "ios" || frontId === undefined || frontId <= lastAnnounced) return;
    lastAnnounced = frontId;
    if (message) AccessibilityInfo.announceForAccessibility(message);
  }, [frontId, message]);

  const undo = (id: number) => {
    setGuarding(true);
    clearTimeout(guardTimer.current);
    guardTimer.current = setTimeout(() => setGuarding(false), DOUBLE_TAP_MS);
    toastStack.undo(id);
  };

  return (
    <GestureHandlerRootView
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      style={StyleSheet.absoluteFill}
    >
      {stack.map((toast) => (
        <ToastCard
          key={toast.slot}
          toast={toast}
          depth={toast.live ? live.length - 1 - live.indexOf(toast) : 0}
          front={toast === front}
          frontHeight={frontHeight}
          left={left}
          width={width}
          bottom={bottom}
          onFrontHeight={setFrontHeight}
          onUndo={undo}
        />
      ))}
      {guarding && (
        <View
          aria-hidden
          onStartShouldSetResponder={() => true}
          style={{ position: "absolute", left, bottom, width, height: frontHeight }}
        />
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    minHeight: MIN_HEIGHT,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    justifyContent: "center",
    boxShadow: "0 6px 20px rgba(27,31,28,0.18)",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingLeft: spacing.xl,
    paddingRight: 6,
    paddingVertical: 6,
  },
  words: { flex: 1, minWidth: 0, paddingVertical: 3 },
  undo: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
});
