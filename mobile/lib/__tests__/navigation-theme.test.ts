import { colors, fonts } from "@/constants/theme";
import { navigationTheme, stackHeaderOptions } from "@/lib/navigation-theme";

it.each(["light", "dark"] as const)("builds the %s navigation theme from the app's tokens", (scheme) => {
  const theme = navigationTheme(scheme);

  expect(theme.dark).toBe(scheme === "dark");
  expect(theme.colors).toMatchObject({
    primary: colors[scheme].accent,
    background: colors[scheme].bg,
    card: colors[scheme].bg,
    text: colors[scheme].text,
    border: colors[scheme].border,
  });
});

it.each(["light", "dark"] as const)("themes native %s headers to the page", (scheme) => {
  const options = stackHeaderOptions(scheme);

  expect(options.headerStyle.backgroundColor).toBe(colors[scheme].bg);
  expect(options.headerTintColor).toBe(colors[scheme].text);
  expect(options.headerShadowVisible).toBe(false);
  expect(options.headerTitleStyle).toMatchObject({ fontFamily: fonts.bodyStrong, color: colors[scheme].text });
});
