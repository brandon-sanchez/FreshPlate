import React from "react";
import { Keyboard, type KeyboardEvent } from "react-native";
import { act, cleanup, render } from "@testing-library/react-native";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import GlassTabBar from "@/components/glass-tab-bar";

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@/components/glass-surface", () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 34 }),
}));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

it(
  "clears the navigation bar while typing and restores it when the keyboard closes",
  async () => {
    const listeners = new Map<string, (event: KeyboardEvent) => void>();
    const addListener = Keyboard.addListener.bind(Keyboard);
    const removals: jest.SpyInstance[] = [];
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
    jest
      .spyOn(Keyboard, "addListener")
      .mockImplementation((event, callback) => {
        listeners.set(event, callback);
        const subscription = addListener(event, callback);
        removals.push(jest.spyOn(subscription, "remove"));
        return subscription;
      });
    const props = {
      state: { index: 0, routes: [{ key: "recipes", name: "recipes" }] },
      descriptors: { recipes: { options: { title: "Recipes" } } },
      navigation: { emit: jest.fn(), navigate: jest.fn() },
    } as unknown as BottomTabBarProps;
    const view = await render(<GlassTabBar {...props} />);
    expect(view.getByTestId("glass-tab-bar")).toBeTruthy();
    const event: KeyboardEvent = {
      duration: 0,
      easing: "keyboard",
      endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 },
    };
    await act(() =>
      listeners.get(
        "keyboardDidShow",
      )?.(event),
    );
    expect(view.queryByTestId("glass-tab-bar")).toBeNull();
    await act(() =>
      listeners.get(
        "keyboardDidHide",
      )?.(event),
    );
    expect(view.getByTestId("glass-tab-bar")).toBeTruthy();
    await view.unmount();
    for (const remove of removals) expect(remove).toHaveBeenCalledTimes(1);
  },
);
