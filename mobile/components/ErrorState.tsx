import { useEffect } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";

type ErrorStateProps = {
  /** Bold line naming the failure. Defaults to "Something went wrong". */
  title?: string;
  /** Muted line under the title. Defaults to a check-your-connection hint. */
  message?: string;
  /** Shows a Try again button that calls this. */
  onRetry?: () => void;
};

/**
 * Renders the app's one full-area error: a red "Error" label, a display-face
 * title, a muted message and an optional Try again button. Fills and centers
 * in its parent. Screen readers hear "Error", the title and the message when it
 * appears or either one changes.
 */
function ErrorState({
  title = "Something went wrong",
  message = "We couldn't load this right now. Check your connection and try again.",
  onRetry,
}: ErrorStateProps) {
  const { colors, fonts, fontSize, lineHeight, radius, spacing } = useTheme();

  useEffect(() => {
    // iOS gives accessibilityRole="alert" no trait, so only an announcement reaches VoiceOver.
    AccessibilityInfo.announceForAccessibilityWithOptions(`Error. ${title}. ${message}`, {
      queue: true,
    });
  }, [title, message]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 48,
        paddingHorizontal: spacing.xxxl,
        gap: spacing.sm,
      }}
    >
      <Text
        style={{
          color: colors.crit,
          fontFamily: fonts.bodyStrong,
          fontSize: fontSize.caption,
          letterSpacing: 0.7,
          textTransform: "uppercase",
          marginBottom: spacing.xs,
        }}
      >
        Error
      </Text>
      <Text
        accessibilityRole="header"
        style={{
          color: colors.text,
          fontFamily: fonts.display,
          fontSize: fontSize.heading,
          textAlign: "center",
          letterSpacing: -0.3,
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          color: colors.textMuted,
          fontFamily: fonts.body,
          fontSize: fontSize.label,
          textAlign: "center",
          lineHeight: lineHeight.label,
        }}
      >
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          hitSlop={4}
          style={({ pressed }) => ({
            marginTop: spacing.md,
            paddingVertical: 10,
            paddingHorizontal: spacing.cardPad,
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Text
            style={{
              color: colors.text,
              fontFamily: fonts.bodyStrong,
              fontSize: fontSize.label,
              letterSpacing: -0.1,
            }}
          >
            Try again
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default ErrorState;
