import { useEffect } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { KITCHEN_COLORS } from "@/components/fridge-chef/kitchen-scene";
import { fontSize, lineHeight, radius } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { easeOut, progress } from "@/lib/chef-motion";
import { FAIL_S } from "@/lib/fail-motion";

const TITLE = "We couldn’t make your recipes";
const TEXT = "Your answers are saved, so you can try again.";
const MAX_FONT_SCALE_BESIDE_CHEF = 1.3;

type FailedTryProps = {
  /** Seconds since the failed try's animation started. */
  finish: SharedValue<number>;
  /** Places the message under the chef. */
  style: StyleProp<ViewStyle>;
  onRetry: () => void;
  onEditAnswers: () => void;
};

/**
 * Says that making the recipes failed, once the chef looks sorry, and offers
 * another try. Announces itself to screen readers when it mounts.
 */
export default function FailedTry({
  finish,
  style,
  onRetry,
  onEditAnswers,
}: FailedTryProps) {
  const { fonts } = useTheme();
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${TITLE}. ${TEXT}`);
  }, []);
  const appearing = useAnimatedStyle(() => {
    const shown = easeOut(
      progress(finish.get(), FAIL_S.message, FAIL_S.message + 0.4),
    );
    return { opacity: shown, transform: [{ translateY: (1 - shown) * 10 }] };
  });
  return (
    <Animated.View style={[styles.message, style, appearing]}>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={MAX_FONT_SCALE_BESIDE_CHEF}
        style={[styles.title, { fontFamily: fonts.display }]}
      >
        {TITLE}
      </Text>
      <Text
        maxFontSizeMultiplier={MAX_FONT_SCALE_BESIDE_CHEF}
        style={[styles.text, { fontFamily: fonts.body }]}
      >
        {TEXT}
      </Text>
      <View style={styles.actions}>
        <Action label="Change answers" color="#FFFFFF" onPress={onEditAnswers} />
        <Action
          label="Try again"
          color={KITCHEN_COLORS.counter}
          backgroundColor={KITCHEN_COLORS.wall}
          onPress={onRetry}
        />
      </View>
    </Animated.View>
  );
}

function Action({
  label,
  color,
  backgroundColor,
  onPress,
}: {
  label: string;
  color: string;
  backgroundColor?: string;
  onPress: () => void;
}) {
  const { fonts } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor },
        pressed && styles.pressed,
      ]}
    >
      <Text
        maxFontSizeMultiplier={MAX_FONT_SCALE_BESIDE_CHEF}
        style={[styles.actionText, { color, fontFamily: fonts.bodyStrong }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  message: {
    position: "absolute",
    left: 24,
    right: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: "#FFFFFF",
    fontSize: fontSize.title,
    lineHeight: lineHeight.title,
    letterSpacing: -0.4,
    textAlign: "center",
  },
  text: {
    color: "#FFFFFF",
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    marginTop: 6,
    textAlign: "center",
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  action: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    borderCurve: "continuous",
  },
  actionText: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  pressed: { opacity: 0.8 },
});
