import React from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import AppTabs from "@/components/app-tabs";

const tab = (name: string) =>
  function TestScreen() {
    return <Text>{name}</Text>;
  };

it("opens every tab in the system tab bar", () => {
  const app = renderRouter(
    {
      _layout: AppTabs,
      index: tab("Home screen"),
      inventory: tab("Inventory screen"),
      "add-item": tab("Add screen"),
      recipes: tab("Recipes screen"),
      profile: tab("Profile screen"),
    },
    { initialUrl: "/" },
  );

  for (const [path, text] of [
    ["/inventory", "Inventory screen"],
    ["/add-item", "Add screen"],
    ["/recipes", "Recipes screen"],
    ["/profile", "Profile screen"],
  ] as const) {
    act(() => router.navigate(path));
    expect(app.getPathname()).toBe(path);
    expect(screen.getByText(text)).toBeTruthy();
  }
});
