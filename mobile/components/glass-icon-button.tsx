import type { ComponentProps } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import GlassSurface from "@/components/glass-surface";
import { RecipePressable } from "@/components/recipe-motion";
import { useTheme } from "@/hooks/useTheme";

const SIZE = 44;

type GlassIconButtonProps = {
  /** The Feather icon to draw. */
  icon: ComponentProps<typeof Feather>["name"];
  /** What the button does, read by screen readers. */
  accessibilityLabel: string;
  onPress: () => void;
  /** Position within the parent, such as absolute offsets. */
  style?: StyleProp<ViewStyle>;
  /** Test id for the pressable. */
  testID?: string;
};

/**
 * Renders a round 44-point glass button for back and close controls that
 * float over content, matching the back button in the system header.
 */
export default function GlassIconButton({
  icon,
  accessibilityLabel,
  onPress,
  style,
  testID,
}: GlassIconButtonProps) {
  const { colors } = useTheme();
  return (
    <RecipePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[styles.button, style]}
    >
      <GlassSurface radius={SIZE / 2} interactive style={styles.surface}>
        <Feather name={icon} size={22} color={colors.text} />
      </GlassSurface>
    </RecipePressable>
  );
}

const styles = StyleSheet.create({
  button: { width: SIZE, height: SIZE },
  surface: {
    width: SIZE,
    height: SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
});
