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
// Android's bar, because a test can press its tabs.
jest.mock("@/components/app-tabs", () =>
  jest.requireActual("@/components/app-tabs.tsx"),
);
jest.mock("@/hooks/useWaitCue", () => ({ useWaitCue: () => {} }));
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
      "(tabs)/recipes": tab("Recipes screen"),
      "(tabs)/profile": tab("Profile screen"),
      "food/[id]": tab("Food screen"),
    },
    { initialUrl: "/inventory" },
  );
}

const pressRecipesTab = () =>
  fireEvent.press(screen.getByTestId("tab-recipes", { includeHiddenElements: true }));

it("ignores tab presses until the screen above the tabs is gone", async () => {
  const app = await renderApp();
  await act(() => router.push("/food/eggs"));

  await pressRecipesTab();
  expect(app.getPathname()).toBe("/food/eggs");

  await act(() => router.back());
  expect(app.getPathname()).toBe("/inventory");

  await pressRecipesTab();
  expect(app.getPathname()).toBe("/recipes");
});
