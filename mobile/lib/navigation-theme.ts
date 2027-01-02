import { DarkTheme, DefaultTheme, type Theme } from "expo-router/react-navigation";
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
 * Returns the native stack header options every pushed screen shares: the
 * page background with no hairline, `text`-colored back button and a
 * `heading`-sized title in the strong body face.
 */
export function stackHeaderOptions(scheme: Scheme) {
  const c = colors[scheme];
  return {
    headerBackTitle: "Back",
    headerStyle: { backgroundColor: c.bg },
    headerShadowVisible: false,
    headerTintColor: c.text,
    headerTitleStyle: { fontFamily: fonts.bodyStrong, fontSize: fontSize.heading, color: c.text },
    contentStyle: { backgroundColor: c.bg },
  } as const;
}
