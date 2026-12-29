import { Minus, Plus } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { radius } from "@/constants/theme";

type StepButtonProps = {
  /** `minus` steps down, `plus` steps up. */
  icon: "minus" | "plus";
  /** VoiceOver label naming what the step changes, such as "Use less Milk". */
  label: string;
  /** Dims the button and ignores presses, such as at the lowest amount. */
  disabled?: boolean;
  /** Called on press. */
  onPress: () => void;
};

/** Renders one round accent button of a stepper. */
export default function StepButton({ icon, label, disabled = false, onPress }: StepButtonProps) {
  const { colors } = useTheme();
  const Icon = icon === "minus" ? Minus : Plus;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={7}
      style={[styles.button, { backgroundColor: colors.accent, opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon size={16} color={colors.accentInk} />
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
});
