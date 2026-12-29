import { Pressable, StyleSheet } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useTheme } from "@/hooks/useTheme";
import { radius } from "@/constants/theme";

type StepButtonProps = {
  /** `minus` steps down, `plus` steps up. */
  icon: "minus" | "plus";
  /** VoiceOver label naming what the step changes, such as "Use less Milk". */
  label: string;
  /** Dims the button and ignores presses, such as at the lowest amount. */
  disabled?: boolean;
  /**
   * `filled` is a small accent button. `quiet` is a larger neutral one.
   * Defaults to `filled`.
   */
  variant?: "filled" | "quiet";
  /** Called on press. */
  onPress: () => void;
};

/** Renders one round button of a stepper. */
export default function StepButton({
  icon,
  label,
  disabled = false,
  variant = "filled",
  onPress,
}: StepButtonProps) {
  const { colors } = useTheme();
  const quiet = variant === "quiet";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={quiet ? 0 : 7}
      style={({ pressed }) => [
        styles.button,
        quiet && styles.quiet,
        {
          backgroundColor: quiet ? colors.surfaceAlt : colors.accent,
          opacity: disabled ? 0.4 : pressed && quiet ? 0.6 : 1,
        },
      ]}
    >
      <Feather
        name={icon}
        size={quiet ? 20 : 16}
        color={quiet ? colors.text : colors.accentInk}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  quiet: { width: 44, height: 44 },
});
