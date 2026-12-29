import * as Haptics from "expo-haptics";
import { notifyManager } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import type { KitchenBasicsList } from "@/lib/kitchen-basics";
import { SLIDE } from "@/lib/motion";
import {
  closedContentHeight,
  handleAt,
  liftFrom,
  nextSlot,
  offsetOnceClosed,
  slotTop,
  type EditLayout,
  type Slot,
} from "@/lib/spice-drag";

const SCROLL_EDGE_TOP = 56;
const SCROLL_EDGE_BOTTOM = 70;
const SCROLL_POINTS_PER_MS = 0.42;
const SCROLL_AFTER_MOVE = 6;

/** The group or item under the finger, and where it will land. */
export type Lifted = { id: string; slot: Slot };

type Drag = Lifted & { rest: EditLayout; height: number; settling: boolean };

type SpiceDragOptions = {
  /** The groups and items on the edit screen. */
  list: KitchenBasicsList;
  /** The groups whose items show. */
  openIds: ReadonlySet<string>;
  /** The space between two cards, in points. */
  gap: number;
  /** Lands a drop at once instead of sliding it into place. */
  reducedMotion: boolean;
  /** Called when a group is lifted. Must close every group. */
  onLiftGroup: () => void;
  /** Called with where the group or item was dropped. */
  onDrop: (lifted: Lifted) => void;
};

/**
 * Returns what the edit screen needs to drag groups and items by their
 * handles. One gesture covers the whole list, so a drag survives its row
 * moving to another group. While `lifted` is set, the caller leaves that row's
 * place empty and draws a copy of it with `floatingStyle`. The list scrolls
 * while the finger is near its top or bottom. Taps the haptic engine on lift.
 */
export function useSpiceDrag({
  list,
  openIds,
  gap,
  reducedMotion,
  onLiftGroup,
  onDrop,
}: SpiceDragOptions) {
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const scrollOnClose = useRef<number | null>(null);

  const order = useSharedValue<{ id: string; itemIds: string[] | null }[]>([]);
  const heights = useSharedValue<Record<string, number>>({});
  const listTop = useSharedValue(0);
  const viewportHeight = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const offset = useSharedValue(0);
  const drag = useSharedValue<Drag | null>(null);
  const finger = useSharedValue(0);
  const startFinger = useSharedValue(0);
  const top = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    order.set(
      list.map((group) => ({
        id: group.id,
        itemIds: openIds.has(group.id) ? group.basics.map((b) => b.id) : null,
      })),
    );
  }, [list, openIds, order]);

  const measure = useCallback(
    (id: string, height: number) => {
      heights.modify((all) => {
        "worklet";
        (all as Record<string, number>)[id] = height;
        return all;
      });
    },
    [heights],
  );

  const aim = () => {
    "worklet";
    const now = drag.get();
    if (!now) return;
    const center = top.get() + now.height / 2 + offset.get();
    const slot = nextSlot(now.rest, now.height, now.slot, center);
    if (slot === now.slot) return;
    drag.set({ ...now, slot });
    scheduleOnRN(setLifted, { id: now.id, slot });
  };

  const autoscroll = useFrameCallback(({ timeSincePreviousFrame }) => {
    const now = drag.get();
    if (!now || now.settling) return;
    if (Math.abs(finger.get() - startFinger.get()) <= SCROLL_AFTER_MOVE) return;
    const direction =
      finger.get() < SCROLL_EDGE_TOP
        ? -1
        : finger.get() > viewportHeight.get() - SCROLL_EDGE_BOTTOM
          ? 1
          : 0;
    if (direction === 0) return;
    const step = direction * SCROLL_POINTS_PER_MS * (timeSincePreviousFrame ?? 16);
    const end = Math.max(0, contentHeight.get() - viewportHeight.get());
    const next = Math.min(Math.max(offset.get() + step, 0), end);
    if (next === offset.get()) return;
    offset.set(next);
    scrollTo(scrollRef, 0, next, false);
    aim();
  }, false);

  const lift = useCallback(
    (next: Lifted, scrollY: number | null) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setLifted(next);
      if (scrollY !== null) {
        scrollOnClose.current = scrollY;
        onLiftGroup();
      }
      autoscroll.setActive(true);
    },
    [autoscroll, onLiftGroup],
  );
  useLayoutEffect(() => {
    if (scrollOnClose.current === null) return;
    scrollRef.current?.scrollTo({ y: scrollOnClose.current, animated: false });
    scrollOnClose.current = null;
  }, [lifted, scrollRef]);
  const land = useCallback(
    (at: Lifted) => {
      autoscroll.setActive(false);
      onDrop(at);
      // TanStack Query delivers the dropped list to the screen from this queue.
      // Clearing the slot any sooner would flash the old order.
      notifyManager.schedule(() => {
        drag.set(null);
        setLifted(null);
      });
    },
    [autoscroll, drag, onDrop],
  );

  const gesture = Gesture.Pan()
    .withTestId("spice-drag")
    .manualActivation(true)
    .onTouchesDown((event, manager) => {
      const touch = event.allTouches[0];
      if (drag.get()) return;
      const measured = heights.get();
      const layout: EditLayout = {
        top: listTop.get(),
        gap,
        groups: order.get().map((group) => ({
          id: group.id,
          headerHeight: measured[group.id] ?? 0,
          items: group.itemIds?.map((id) => ({ id, height: measured[id] ?? 0 })) ?? null,
        })),
      };
      const handle = handleAt(layout, touch.x, touch.y + offset.get());
      const start = handle && liftFrom(layout, handle.id);
      if (!handle || !start) {
        manager.fail();
        return;
      }
      cancelAnimation(top);
      finger.set(touch.y);
      startFinger.set(touch.y);
      top.set(handle.top - offset.get());
      opacity.set(1);
      drag.set({ ...start, id: handle.id, settling: false });
      let scrollY: number | null = null;
      if (start.slot.kind === "group") {
        const closed = closedContentHeight(layout, contentHeight.get());
        const shift = slotTop(start.rest, start.height, start.slot) - handle.top;
        scrollY = offsetOnceClosed(offset.get(), shift, closed, viewportHeight.get());
        contentHeight.set(closed);
        offset.set(scrollY);
      }
      manager.begin();
      manager.activate();
      scheduleOnRN(lift, { id: handle.id, slot: start.slot }, scrollY);
    })
    .onUpdate((event) => {
      const now = drag.get();
      if (!now || now.settling) return;
      top.set(top.get() + event.y - finger.get());
      finger.set(event.y);
      aim();
    })
    .onFinalize(() => {
      const now = drag.get();
      if (!now || now.settling) return;
      drag.set({ ...now, settling: true });
      const at: Lifted = { id: now.id, slot: now.slot };
      if (reducedMotion) {
        scheduleOnRN(land, at);
        return;
      }
      if (now.slot.kind === "item" && now.slot.intoId) opacity.set(withTiming(0, SLIDE));
      top.set(
        withTiming(slotTop(now.rest, now.height, now.slot) - offset.get(), SLIDE, () => {
          scheduleOnRN(land, at);
        }),
      );
    });

  const floatingStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: top.get() }],
  }));

  const onScroll = useAnimatedScrollHandler((event) => {
    if (!drag.get()) offset.set(event.contentOffset.y);
  });

  const scrollProps = useMemo(
    () => ({
      ref: scrollRef,
      onScroll,
      scrollEventThrottle: 16,
      onLayout: (event: { nativeEvent: { layout: { height: number } } }) =>
        viewportHeight.set(event.nativeEvent.layout.height),
      onContentSizeChange: (_width: number, height: number) => contentHeight.set(height),
    }),
    [contentHeight, onScroll, scrollRef, viewportHeight],
  );
  const setListTop = useCallback((top: number) => listTop.set(top), [listTop]);

  return {
    /** The gesture for the view that holds the scroll view. */
    gesture,
    /** Props for the `Animated.ScrollView` that holds the cards. */
    scrollProps,
    /** What is lifted, or `null`. */
    lifted,
    /** Places the lifted copy, from the top of the gesture's view, and fades it out as a closed group takes it. */
    floatingStyle,
    /** Records the height of a group's header or an item's row. */
    measure,
    /** Records where the first card starts in the scrolling content. */
    setListTop,
  };
}
