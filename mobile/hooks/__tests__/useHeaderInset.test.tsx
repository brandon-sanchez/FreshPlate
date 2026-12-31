import React from "react";
import { renderHook } from "@testing-library/react-native";
import { HeaderHeightContext } from "@react-navigation/elements";
import { useHeaderInset } from "@/hooks/useHeaderInset";

let mockLiquidGlass = false;
jest.mock("expo-glass-effect", () => ({
  isLiquidGlassAvailable: () => mockLiquidGlass,
}));

const underHeader = ({ children }: { children: React.ReactNode }) => (
  <HeaderHeightContext.Provider value={106}>{children}</HeaderHeightContext.Provider>
);

it.each([
  { glass: true, inset: 106 },
  { glass: false, inset: 0 },
])("covers $inset pt of the screen when Liquid Glass is $glass", ({ glass, inset }) => {
  mockLiquidGlass = glass;
  const { result } = renderHook(() => useHeaderInset(), { wrapper: underHeader });
  expect(result.current).toBe(inset);
});
