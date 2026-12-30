import { isLiquidGlassAvailable } from "expo-glass-effect";
import { DarkTheme, DefaultTheme, type Theme } from "@react-navigation/native";
import { colors, fonts, fontSize } from "@/constants/theme";

type Scheme = "light" | "dark";

/**
 * Returns the React Navigation theme built from the app's color tokens, so
 * native headers, screen backgrounds and borders match the app in both modes.
 */
export function navigationTheme(scheme: Scheme): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const c = colors[scheme];
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.accent,
      background: c.bg,
      card: c.bg,
      text: c.text,
      border: c.border,
      notification: c.crit,
    },
  };
}

/**
 * Returns the native stack header options every pushed screen shares: a
 * `text`-colored back button and a `heading`-sized title in the strong body
 * face. With Liquid Glass the header is transparent and content scrolls under
 * it, so a screen pads its content by `useHeaderInset`. Elsewhere the header
 * has the page background and no hairline.
 */
export function stackHeaderOptions(scheme: Scheme) {
  const c = colors[scheme];
  const header = isLiquidGlassAvailable()
    ? ({ headerTransparent: true, headerBackButtonDisplayMode: "minimal" } as const)
    : { headerStyle: { backgroundColor: c.bg } };
  return {
    ...header,
    headerBackTitle: "Back",
    headerShadowVisible: false,
    headerTintColor: c.text,
    headerTitleStyle: { fontFamily: fonts.bodyStrong, fontSize: fontSize.heading, color: c.text },
    contentStyle: { backgroundColor: c.bg },
  };
}
