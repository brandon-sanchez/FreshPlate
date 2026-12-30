import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import RecipeSweepExit from "@/components/recipe-sweep-exit";
import { motionDuration, recipeSpring } from "@/constants/motion";
import { radius } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { fingerDown, fingerMoved, fingerReleased, type FingerSpeed } from "@/lib/finger-speed";
import {
  STACK_DEPTH,
  cardPlacement,
  rubberBand,
  type StackEdges,
  type StackInsets,
} from "@/lib/recipe-stack-layout";

/** One slot in {@link RecipeStack}. */
export type RecipeStackItem = {
  /** Stable key for the slot. */
  id: string;
  content: ReactNode;
  /** Set while the slot's card leaves in a sweep: its delay in milliseconds. */
  exitDelayMs?: number;
};

/** What a parent can ask of {@link RecipeStack}. */
export type RecipeStackHandle = {
  /** Brings a slot to the front. */
  goTo: (index: number) => void;
};

type RecipeStackProps = {
  ref?: Ref<RecipeStackHandle>;
  items: RecipeStackItem[];
  /** Height of the space for the stack with the bar closed, in points. */
  height: number;
  /** Tallest a card may get, in points. */
  maxCardHeight: number;
  insets: StackInsets;
  edges: StackEdges;
  /** Space left and right of the front card, in points. */
  margin: number;
  /** 0 with the bar closed, 1 with it open. */
  openness: SharedValue<number>;
  /** Height the open bar takes from the stack, in points. */
  reveal: number;
  /** The front slot's index. It moves continuously during a swipe. */
  position: SharedValue<number>;
  /** The slot at the front when the stack mounts. */
  initialIndex: number;
  /** Plays the cards' arrival once, for recipes that were just made. */
  dealIn: boolean;
  reducedMotion: boolean;
  /** The slot an Undo just put back, which the stack brings to the front. */
  returningId?: string | null;
  /** Called with the front slot's index when it changes. */
  onActiveIndexChange: (index: number) => void;
};

/** How far a finger travels to move the stack by one card, in points. */
const SWIPE_DISTANCE = 180;
/** Height that takes a tap for the next card's edge, in points. */
const EDGE_TARGET = 44;

function clampIndex(index: number, last: number) {
  "worklet";
  return Math.max(0, Math.min(last, index));
}

/**
 * A stack of recipe cards the cook moves through with vertical swipes, one
 * card at a time. The next two cards show their bottom edges and the last one
 * its top edge, and a tap on an edge brings that card forward.
 *
 * While the bar below opens, the cards give up photo height by the same
 * amount, so the stack always ends above the bar.
 */
export default function RecipeStack({
  ref,
  items,
  height,
  maxCardHeight,
  insets,
  edges,
  margin,
  openness,
  reveal,
  position,
  initialIndex,
  dealIn,
  reducedMotion,
  returningId = null,
  onActiveIndexChange,
}: RecipeStackProps) {
  const lastIndex = Math.max(0, items.length - 1);
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const activeIndex = Math.min(selectedIndex, lastIndex);
  const activeRef = useRef(activeIndex);
  const dragStart = useSharedValue(0);
  const dragging = useSharedValue(false);
  const finger = useSharedValue<FingerSpeed>({ point: 0, time: 0, speed: 0 });
  const deal = useSharedValue(dealIn && !reducedMotion ? 0 : 1);

  useEffect(() => {
    deal.set(reducedMotion ? 1 : withSpring(1, { duration: 520, dampingRatio: 0.9 }));
  }, [deal, reducedMotion]);

  const goTo = useCallback(
    (index: number) => {
      const next = clampIndex(index, lastIndex);
      activeRef.current = next;
      setSelectedIndex(next);
      position.set(reducedMotion ? next : withSpring(next, recipeSpring.stack));
    },
    [lastIndex, position, reducedMotion],
  );
  useImperativeHandle(ref, () => ({ goTo }), [goTo]);

  const returningIndex = items.findIndex((item) => item.id === returningId);
  useLayoutEffect(() => {
    if (returningIndex !== -1) goTo(returningIndex);
  }, [goTo, returningIndex]);

  const activeItemId = items[activeIndex]?.id;
  useEffect(() => {
    activeRef.current = activeIndex;
    if (selectedIndex !== activeIndex) goTo(activeIndex);
    onActiveIndexChange(activeIndex);
  }, [activeIndex, activeItemId, goTo, onActiveIndexChange, selectedIndex]);

  const finishDrag = useCallback((index: number) => {
    activeRef.current = index;
    setSelectedIndex(index);
  }, []);

  const pan = Gesture.Pan()
    .withTestId("recipe-stack-pan")
    .activeOffsetY([-12, 12])
    .failOffsetX([-28, 28])
    .onStart(() => {
      cancelAnimation(position);
      dragStart.set(position.get());
      dragging.set(true);
      finger.set(fingerDown());
    })
    .onUpdate(({ translationY }) => {
      finger.set(fingerMoved(finger.get(), translationY));
      if (reducedMotion) return;
      const start = dragStart.get();
      const travel = Math.max(-1, Math.min(1, -translationY / SWIPE_DISTANCE));
      position.set(rubberBand(start + travel, 0, lastIndex, 0.25));
    })
    .onFinalize(({ translationY }, success) => {
      if (!dragging.get()) return;
      dragging.set(false);
      // A swipe moves one card whatever its speed, and a flick back the other
      // way cancels it.
      const velocity = success ? -fingerReleased(finger.get()) / SWIPE_DISTANCE : 0;
      const travel = success
        ? -translationY / SWIPE_DISTANCE + velocity * 0.12
        : 0;
      const step = Math.abs(travel) < 0.4 ? 0 : Math.sign(travel);
      const next = clampIndex(Math.round(dragStart.get()) + step, lastIndex);
      position.set(
        reducedMotion
          ? next
          : withSpring(next, { ...recipeSpring.stack, velocity }),
      );
      scheduleOnRN(finishDrag, next);
    });

  const frame = useMemo(
    () => ({ height, insets, edges, reveal, maxCardHeight }),
    [edges, height, insets, maxCardHeight, reveal],
  );

  return (
    <GestureDetector gesture={pan}>
      <View
        testID="recipe-stack"
        collapsable={false}
        style={{ height }}
      >
        {height > 0 &&
          items.map((item, index) =>
            index < activeIndex - 2 || index > activeIndex + STACK_DEPTH ? null : (
              <StackSlot
                key={item.id}
                item={item}
                index={index}
                active={index === activeIndex}
                returning={item.id === returningId}
                position={position}
                openness={openness}
                deal={deal}
                frame={frame}
                margin={margin}
                reducedMotion={reducedMotion}
              />
            ),
          )}
        {activeIndex > 0 && (
          <Pressable
            accessible={false}
            tabIndex={-1}
            aria-hidden
            onPress={() => goTo(activeRef.current - 1)}
            testID="recipe-stack-edge-above"
            style={[styles.edge, { top: 0, height: insets.top, left: margin, right: margin }]}
          />
        )}
        {activeIndex < lastIndex && (
          <EdgeBelow
            frame={frame}
            openness={openness}
            margin={margin}
            onPress={() => goTo(activeRef.current + 1)}
          />
        )}
      </View>
    </GestureDetector>
  );
}

type StackFrame = {
  height: number;
  insets: StackInsets;
  edges: StackEdges;
  reveal: number;
  maxCardHeight: number;
};

/** The front card's box while the bar is `openness` of the way open. */
function cardBox(frame: StackFrame, openness: number) {
  "worklet";
  const room =
    frame.height - openness * frame.reveal - frame.insets.top - frame.insets.bottom;
  const height = Math.min(frame.maxCardHeight, room);
  return { top: frame.insets.top + (room - height) / 2, height };
}

function EdgeBelow({
  frame,
  openness,
  margin,
  onPress,
}: {
  frame: StackFrame;
  openness: SharedValue<number>;
  margin: number;
  onPress: () => void;
}) {
  const style = useAnimatedStyle(() => {
    const box = cardBox(frame, openness.get());
    const bottom = box.top + box.height + frame.edges.below + frame.edges.belowNext;
    return { transform: [{ translateY: bottom - EDGE_TARGET + 6 }] };
  }, [frame]);
  return (
    <Animated.View style={[styles.edge, { top: 0, left: margin, right: margin, zIndex: 95 }, style]}>
      <Pressable
        accessible={false}
        tabIndex={-1}
        aria-hidden
        onPress={onPress}
        testID="recipe-stack-edge-below"
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

function StackSlot({
  item,
  index,
  active,
  returning,
  position,
  openness,
  deal,
  frame,
  margin,
  reducedMotion,
}: {
  item: RecipeStackItem;
  index: number;
  active: boolean;
  returning: boolean;
  position: SharedValue<number>;
  openness: SharedValue<number>;
  deal: SharedValue<number>;
  frame: StackFrame;
  margin: number;
  reducedMotion: boolean;
}) {
  const { colors } = useTheme();
  // A card that takes a removed card's place moves up from where it was.
  const slot = useSharedValue(index);
  useLayoutEffect(() => {
    slot.set(reducedMotion ? index : withSpring(index, recipeSpring.stack));
  }, [index, reducedMotion, slot]);

  // 1 holds a returning card in front of the stack while the others make room.
  const heldInFront = useSharedValue(returning && !reducedMotion ? 1 : 0);
  useEffect(() => {
    heldInFront.set(
      withDelay(recipeSpring.stack.duration, withTiming(0, { duration: motionDuration.instant })),
    );
  }, [heldInFront]);

  const style = useAnimatedStyle(() => {
    const held = heldInFront.get();
    const distance = (slot.get() - position.get()) * (1 - held);
    const box = cardBox(frame, openness.get());
    const place = cardPlacement(distance, box.height, frame.edges);
    const arriving = 1 - deal.get();
    return {
      height: box.height,
      zIndex: held > 0 ? 101 : Math.round(100 - Math.abs(distance) * 10),
      opacity:
        place.opacity *
        interpolate(deal.get(), [0, 0.6], [0, 1], "clamp"),
      transform: [
        {
          translateY:
            box.top +
            place.translateY +
            arriving * (36 + Math.max(0, distance) * 28),
        },
        { scale: place.scale },
      ],
    };
  }, [frame]);
  const dimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(0.6, Math.abs(slot.get() - position.get()) * (1 - heldInFront.get()) * 0.22),
  }));
  // The card before the front one shows its top, where its photo and Save
  // button would be cut through. It turns blank once it is mostly covered.
  const blankStyle = useAnimatedStyle(() => ({
    opacity: interpolate((slot.get() - position.get()) * (1 - heldInFront.get()), [-0.95, -0.6], [1, 0], "clamp"),
  }));

  return (
    <Animated.View
      testID={`recipe-stack-slot-${index}`}
      pointerEvents={active ? "box-none" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      aria-hidden={!active}
      style={[styles.slot, { left: margin, right: margin }, style]}
    >
      <RecipeSweepExit
        exitDelayMs={item.exitDelayMs}
        reducedMotion={reducedMotion}
        style={styles.fill}
      >
        {item.content}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.dim,
            styles.blank,
            { backgroundColor: colors.surface, borderColor: colors.border },
            blankStyle,
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[styles.dim, { backgroundColor: colors.bg }, dimStyle]}
        />
      </RecipeSweepExit>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: { position: "absolute", top: 0 },
  fill: { flex: 1 },
  dim: { ...StyleSheet.absoluteFillObject, borderRadius: radius.xl, borderCurve: "continuous" },
  blank: { borderWidth: StyleSheet.hairlineWidth },
  edge: { position: "absolute", height: EDGE_TARGET },
});
