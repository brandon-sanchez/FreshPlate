import { ActivityIndicator, Text, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { fontSize } from "@/constants/theme";

type LoadingStateProps = {
  label?: string;
};

/** Shows a centered spinner with an optional label. */
function LoadingState({ label }: LoadingStateProps) {
  const { colors, fonts } = useTheme();

  return (
    <View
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
