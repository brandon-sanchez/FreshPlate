import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { card, newItemGlow } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { type FoodRow, holdsLot } from "@/lib/foodRows";
import { GLOW_FADE } from "@/lib/motion";
import { useNewItemGlowStore } from "@/stores/newItemGlow";

type NewItemGlowProps = {
  /** The food whose card this covers. */
  row: FoodRow;
};

/**
 * An accent ring and halo that fade in and out once over a food's card when
 * the card holds the batch that was just added. Renders nothing otherwise.
 * Place it after the card, in a parent the card fills and that doesn't clip.
 */
export default function NewItemGlow({ row }: NewItemGlowProps) {
  const lotId = useNewItemGlowStore((s) =>
    s.lotId !== null && holdsLot(row, s.lotId) ? s.lotId : null,
  );
  return lotId === null ? null : <Glow key={lotId} lotId={lotId} />;
}

const FADE_IN = {
  duration: GLOW_FADE.inMs,
  easing: GLOW_FADE.easing,
  reduceMotion: ReduceMotion.Never,
};
const FADE_OUT = { ...FADE_IN, duration: GLOW_FADE.outMs };

function Glow({ lotId }: { lotId: string }) {
  const { colors, colorScheme } = useTheme();
  const peakOpacity = newItemGlow.peakOpacity[colorScheme];
  const progress = useSharedValue(0);

  useEffect(() => {
    const { start, end } = useNewItemGlowStore.getState();
    start();
    progress.value = withSequence(
      ReduceMotion.Never,
      withTiming(1, FADE_IN),
      withDelay(
        GLOW_FADE.holdMs,
        withTiming(0, FADE_OUT, (finished) => {
          if (finished) runOnJS(end)(lotId);
        }),
        ReduceMotion.Never,
      ),
    );
    return () => end(lotId);
  }, [progress, lotId]);

  const fade = useAnimatedStyle(() => ({ opacity: progress.value * peakOpacity }));

  return (
    <Animated.View
      testID="new-item-glow"
      pointerEvents="none"
      style={[
        styles.glow,
        {
          borderColor: colors.accent,
          boxShadow: [{ ...newItemGlow.halo, color: colors.accentHalo }],
        },
        fade,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  glow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: card.borderRadius,
    borderWidth: newItemGlow.ringWidth,
    // Android draws an elevated sibling over a flat one whatever their order,
    // so the glow matches the card's elevation, without its shadow.
    elevation: card.elevation,
    shadowColor: "transparent",
  },
});
