import { colors, fonts } from "@/constants/theme";
import { navigationTheme, stackHeaderOptions } from "@/lib/navigation-theme";

let mockLiquidGlass = false;
jest.mock("expo-glass-effect", () => ({
  isLiquidGlassAvailable: () => mockLiquidGlass,
}));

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

describe.each(["light", "dark"] as const)("native %s headers", (scheme) => {
  it("match the page where Liquid Glass is missing", () => {
    mockLiquidGlass = false;
    const options = stackHeaderOptions(scheme);

    expect(options).toMatchObject({
      headerStyle: { backgroundColor: colors[scheme].bg },
      headerTintColor: colors[scheme].text,
      headerShadowVisible: false,
      headerTitleStyle: { fontFamily: fonts.bodyStrong, color: colors[scheme].text },
    });
    expect(options).not.toHaveProperty("headerTransparent");
  });

  it("let content show through with Liquid Glass", () => {
    mockLiquidGlass = true;
    const options = stackHeaderOptions(scheme);

    expect(options).toMatchObject({ headerTransparent: true });
    expect(options).not.toHaveProperty("headerStyle");
  });
});
