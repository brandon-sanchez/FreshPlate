import { ActivityIndicator, Text, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";

type LoadingStateProps = {
  /** Muted text under the spinner, such as "Looking up barcode". */
  label?: string;
};

/**
 * Renders a centered spinner for short blocking work, such as opening one
 * item. Screen readers focus it as one progress element named by the label,
 * or "Loading" without one.
 * Lists show skeleton rows from `skeleton.tsx` instead.
 */
function LoadingState({ label }: LoadingStateProps) {
  const { colors, fonts, fontSize } = useTheme();

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? "Loading"}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 48,
        paddingHorizontal: 24,
        gap: 12,
      }}
    >
      <ActivityIndicator color={colors.accent} />
      {label ? (
        <Text
          style={{
            color: colors.textMuted,
            fontFamily: fonts.body,
            fontSize: fontSize.label,
          }}
        >
          {label}
        </Text>
      ) : null}
    </View>
  );
}

export default LoadingState;
