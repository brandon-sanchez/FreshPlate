import { Check } from "lucide-react-native";
import { useEffect, type Ref } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, lineHeight, radius } from "@/constants/theme";

const CIRCLE = 22;
const HIGHLIGHT_HOLD_MS = 640;
const HIGHLIGHT_FADE_MS = 960;

/** How long a {@link CheckRow}'s highlight lasts, in milliseconds. */
export const HIGHLIGHT_MS = HIGHLIGHT_HOLD_MS + HIGHLIGHT_FADE_MS;

type CheckRowProps = {
  /** The row's main text. It wraps. */
  label: string;
  /** A muted second line. */
  detail?: string;
  /** Fills the circle and shows its check mark. */
  checked: boolean;
  /** The row's role for screen readers. A `button` doesn't announce `checked`. */
  role: "checkbox" | "radio" | "button";
  /** Called when the row is tapped. */
  onPress: () => void;
  /** Tints the row once, then fades the tint away. */
  highlighted?: boolean;
  /** Receives the row's view, for measuring where it is. */
  ref?: Ref<View>;
};

/** Renders one tappable row with a round check mark before its text. */
export default function CheckRow({
  label,
  detail,
  checked,
  role,
  onPress,
  highlighted = false,
  ref,
}: CheckRowProps) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={role === "button" ? undefined : { checked }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {highlighted ? <Highlight color={colors.accentSoft} /> : null}
      <View
        style={[
          styles.circle,
          checked
            ? { backgroundColor: colors.accent, borderColor: colors.accent }
            : { borderColor: colors.textMuted },
        ]}
      >
        {checked ? <Check size={13} strokeWidth={3.5} color={colors.accentInk} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.label, { color: colors.text, fontFamily: fonts.body }]}>{label}</Text>
        {detail ? (
          <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.body }]}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function Highlight({ color }: { color: string }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(
      withDelay(
        HIGHLIGHT_HOLD_MS,
        withTiming(0, {
          duration: HIGHLIGHT_FADE_MS,
          easing: Easing.out(Easing.cubic),
          reduceMotion: ReduceMotion.Never,
        }),
        ReduceMotion.Never,
      ),
    );
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View
      testID="check-row-highlight"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 44,
    paddingVertical: 4,
    paddingLeft: 18,
    paddingRight: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, minWidth: 0 },
  label: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  detail: { fontSize: fontSize.label, lineHeight: lineHeight.label },
});
