import { StyleSheet, Text } from "react-native";
import { RecipePressable } from "@/components/recipe-motion";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, radius } from "@/constants/theme";

type BlockButtonProps = {
  label: string;
  onPress: () => void;
  /** `primary` is filled with the accent color; `secondary` is a quiet fill. */
  variant: "primary" | "secondary";
  /** Greys the button out and ignores taps. */
  disabled?: boolean;
  testID?: string;
};

/**
 * Renders a full-width 48 pt button with a press shrink. Mirrors the
 * mockup's block `Button` at size `md` in `ui.jsx`.
 */
export default function BlockButton({
  label,
  onPress,
  variant,
  disabled = false,
  testID,
}: BlockButtonProps) {
  const { colors, fonts } = useTheme();
  const filled = variant === "primary" && !disabled;
  const labelColor = disabled ? colors.textMuted : filled ? colors.accentInk : colors.text;
  return (
    <RecipePressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      testID={testID}
      style={[
        styles.button,
        { backgroundColor: filled ? colors.accent : colors.surfaceAlt },
      ]}
    >
      <Text
        style={[
          styles.label,
          {
            color: labelColor,
            fontFamily: fonts.bodyStrong,
          },
        ]}
      >
        {label}
      </Text>
    </RecipePressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: "stretch",
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: fontSize.body, textAlign: "center" },
});
