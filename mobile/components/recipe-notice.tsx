import { useEffect, type ComponentProps } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import BlockButton from "@/components/block-button";
import { motionDuration } from "@/constants/motion";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";

/** A button under a notice. */
export type NoticeAction = ComponentProps<typeof BlockButton>;

type RecipeNoticeProps = {
  /** Icon on the front card of the small stack. */
  icon: ComponentProps<typeof Feather>["name"];
  title: string;
  /** The sentence under the title. */
  message?: string;
  /** `busy` pulses the small stack, and `error` is read out as an error. */
  tone?: "plain" | "busy" | "error";
  /** Buttons under the text, in order. */
  actions?: NoticeAction[];
  /** Leaves out the small stack and sets the buttons side by side, for a short card. */
  compact?: boolean;
  testID?: string;
};

/**
 * Fills the space of the recipe cards when there are none to show: while they
 * load, when something failed, and when there is nothing yet. A small stack of
 * blank cards stands where the recipes would be.
 */
export default function RecipeNotice({
  icon,
  title,
  message,
  tone = "plain",
  actions = [],
  compact = false,
  testID,
}: RecipeNoticeProps) {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const spoken = message ? `${title}. ${message}` : title;
  useEffect(() => {
    // iOS gives the alert role no trait, so only an announcement reaches VoiceOver.
    if (tone !== "error") return;
    AccessibilityInfo.announceForAccessibilityWithOptions(`Error. ${spoken}`, { queue: true });
  }, [spoken, tone]);
  return (
    <Animated.View
      testID={testID}
      // The wait is often too short to need a notice, so it shows up late.
      entering={
        tone === "busy"
          ? FadeIn.delay(200).duration(motionDuration.fast)
          : FadeIn.duration(motionDuration.fast)
      }
      style={[styles.notice, compact && styles.compact]}
    >
      <View
        accessible
        accessibilityRole={
          tone === "busy" ? "progressbar" : tone === "error" ? "alert" : "text"
        }
        accessibilityLabel={spoken}
        accessibilityLiveRegion="polite"
        style={styles.copy}
      >
        {!compact && <SmallStack icon={icon} pulsing={tone === "busy" && !reducedMotion} />}
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.display }]}>
          {title}
        </Text>
        {message ? (
          <Text style={[styles.message, { color: colors.textMuted, fontFamily: fonts.body }]}>
            {message}
          </Text>
        ) : null}
      </View>
      {actions.length > 0 && (
        <View style={[styles.actions, compact && styles.actionsRow]}>
          {actions.map((action) => (
            <View key={action.label} style={compact && styles.half}>
              <BlockButton {...action} narrow={compact} />
            </View>
          ))}
        </View>
      )}
    </Animated.View>
  );
}

function SmallStack({
  icon,
  pulsing,
}: {
  icon: ComponentProps<typeof Feather>["name"];
  pulsing: boolean;
}) {
  const { colors } = useTheme();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(
      pulsing
        ? withRepeat(withTiming(0.4, { duration: 850, easing: Easing.inOut(Easing.quad) }), -1, true)
        : 1,
    );
    return () => cancelAnimation(opacity);
  }, [opacity, pulsing]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const card = { backgroundColor: colors.surface, borderColor: colors.border };
  return (
    <View style={styles.stack}>
      <View style={[styles.card, styles.back, card]} />
      <View style={[styles.card, styles.middle, card]} />
      <View style={[styles.card, styles.front, card]}>
        <Animated.View style={[styles.picture, { backgroundColor: colors.accentSoft }, pulse]}>
          <Feather name={icon} size={22} color={colors.accent} />
        </Animated.View>
        <View style={[styles.line, { backgroundColor: colors.surfaceAlt }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg,
    gap: spacing.xl,
  },
  compact: { paddingHorizontal: spacing.md, gap: spacing.lg },
  copy: { alignItems: "center", maxWidth: 300 },
  title: {
    fontSize: fontSize.title,
    lineHeight: lineHeight.title,
    letterSpacing: -0.3,
    textAlign: "center",
  },
  message: {
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    textAlign: "center",
    marginTop: spacing.sm,
  },
  actions: { alignSelf: "center", width: "100%", maxWidth: 300, gap: spacing.listGap },
  actionsRow: { flexDirection: "row" },
  // Room follows the label, so a longer one stays on one line.
  half: { flexGrow: 1, flexShrink: 1 },
  stack: { width: 92, height: 102, marginBottom: spacing.lg },
  card: {
    position: "absolute",
    alignSelf: "center",
    borderRadius: radius.md,
    borderCurve: "continuous",
    borderWidth: 1,
  },
  back: { width: 68, height: 30, bottom: 0 },
  middle: { width: 80, height: 30, bottom: 6 },
  front: { width: 92, height: 90, top: 0, padding: 6, gap: 8 },
  picture: {
    flex: 1,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  line: { height: 8, width: "60%", marginBottom: 4, marginLeft: 2, borderRadius: radius.pill },
});
