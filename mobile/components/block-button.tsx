import { StyleSheet, Text } from "react-native";
import { RecipePressable } from "@/components/recipe-motion";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, radius, spacing } from "@/constants/theme";

type BlockButtonProps = {
  label: string;
  onPress: () => void;
  /** `primary` is filled with the accent color; `secondary` is a quiet fill. */
  variant: "primary" | "secondary";
  /** Dims the button and ignores presses. */
  disabled?: boolean;
  /** Less space beside the label, for two buttons on one line. */
  narrow?: boolean;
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
  narrow = false,
  testID,
}: BlockButtonProps) {
  const { colors, fonts } = useTheme();
  const primary = variant === "primary";
  return (
    <RecipePressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      testID={testID}
      style={[
        styles.button,
        narrow && styles.narrow,
        {
          backgroundColor: primary ? colors.accent : colors.surfaceAlt,
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          {
            color: primary ? colors.accentInk : colors.text,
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
  narrow: { paddingHorizontal: spacing.md },
  label: { fontSize: fontSize.body },
});
