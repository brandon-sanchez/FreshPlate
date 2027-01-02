import { useColorScheme } from "react-native";
import { card, colors, fonts, fontSize, lineHeight, radius, spacing } from "@/constants/theme";

/**
 * Returns the design tokens for the device's current color scheme: colors for
 * light or dark mode, plus the scheme-independent fonts, type scale, radii,
 * spacing and card treatment. Re-renders when the system appearance changes.
 */
export function useTheme() {
  const colorScheme = useColorScheme() ?? "light";

  return {
    colors: colors[colorScheme],
    fonts,
    fontSize,
    lineHeight,
    radius,
    spacing,
    card: { ...card, borderWidth: 1, borderColor: colors[colorScheme].border },
    colorScheme,
  };
}
