import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";

type CardProps = {
  children: ReactNode;
  /** Pads the content by the `cardPad` spacing token. Defaults to true. */
  padded?: boolean;
  /** Makes the whole card one button. */
  onPress?: () => void;
  /** Read by screen readers when the card is a button. */
  accessibilityLabel?: string;
  /** Layout overrides such as margins or a different padding. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Renders the app's one card: a `surface` panel with the card radius and soft
 * shadow, and no border. Dims while pressed when `onPress` is set.
 */
export function Card({ children, padded = true, onPress, accessibilityLabel, style, testID }: CardProps) {
  const { colors, card, spacing } = useTheme();
  const base: ViewStyle = {
    ...card,
    backgroundColor: colors.surface,
    padding: padded ? spacing.cardPad : 0,
  };

  if (!onPress) {
    return (
      <View testID={testID} style={[base, style]}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}
