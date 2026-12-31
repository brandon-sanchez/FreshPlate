import React from "react";
import { Text } from "react-native";
import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import TabLayout from "@/app/(tabs)/_layout";

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@/components/glass-surface", () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));
// Jest resolves the iOS file, whose system bar has no pressable views to test.
jest.mock("@/components/app-tabs", () =>
  jest.requireActual("@/components/app-tabs.tsx"),
);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));

const tab = (name: string) =>
  function TestScreen() {
    return <Text>{name}</Text>;
  };

function renderApp() {
  return renderRouter(
    {
      _layout: () => <Stack />,
      "(tabs)/_layout": TabLayout,
      "(tabs)/index": tab("Home screen"),
      "(tabs)/inventory": tab("Inventory screen"),
      "(tabs)/add-item": tab("Add screen"),
      "(tabs)/recipes": tab("Recipes screen"),
      "(tabs)/profile": tab("Profile screen"),
      "food/[id]": tab("Food screen"),
    },
    { initialUrl: "/inventory" },
  );
}

const pressRecipesTab = () =>
  fireEvent.press(screen.getByTestId("tab-recipes", { includeHiddenElements: true }));

it("ignores tab presses until the screen above the tabs is gone", () => {
  const app = renderApp();
  act(() => router.push("/food/eggs"));

  pressRecipesTab();
  expect(app.getPathname()).toBe("/food/eggs");

  act(() => router.back());
  expect(app.getPathname()).toBe("/inventory");

  pressRecipesTab();
  expect(app.getPathname()).toBe("/recipes");
});
