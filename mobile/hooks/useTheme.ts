import { useColorScheme } from "react-native";
import { colors, fonts, spacing, card } from "@/constants/theme"

/**
 * Returns the color tokens for the system color scheme, light when unknown,
 * with the font, spacing and card tokens and the scheme itself.
 */
export function useTheme() {
  const colorScheme = useColorScheme() ?? "light"

  return { colors: colors[colorScheme], fonts, spacing, card, colorScheme}
}
