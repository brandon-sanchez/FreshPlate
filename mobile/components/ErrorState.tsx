import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, radius } from "@/constants/theme";

type ErrorStateProps = {
  title?: string;
  message?: string;
  onRetry?: () => void;
};

/** Shows a centered error message, with a "Try again" button when `onRetry` is set. */
function ErrorState({
  title = "Something went wrong",
  message = "We couldn't load this right now. Check your connection and try again.",
  onRetry,
}: ErrorStateProps) {
  const { colors, fonts } = useTheme();

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 48,
        paddingHorizontal: 32,
        gap: 8,
      }}
    >
      <Text
        style={{
          color: colors.crit,
          fontFamily: fonts.bodyStrong,
          fontSize: fontSize.caption,
          letterSpacing: 0.7,
          textTransform: "uppercase",
          marginBottom: 4,
        }}
      >
        Error
      </Text>
      <Text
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
          lineHeight: 19,
        }}
      >
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={{
            marginTop: 14,
            paddingHorizontal: 18,
            paddingVertical: 10,
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          }}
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
