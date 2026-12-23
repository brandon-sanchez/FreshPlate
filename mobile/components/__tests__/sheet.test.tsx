import React from "react";
import { Keyboard, Modal, StyleSheet, Text, type KeyboardEvent } from "react-native";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Sheet, SheetFooter } from "@/components/sheet";
import { showUndoToast } from "@/components/toastConfig";
import Toast from "@/lib/toast";

jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));

const FOOTER_TOP = 34 + 48 + 8;
const FOOTER_TOP_OVER_KEYBOARD = 336 + 12 + 48 + 8;
const GAP = 12;

function sheet(open: boolean) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <Sheet open={open} onClose={jest.fn()} title="Edit group" closeLabel="Close" size="short">
        <Text>Body</Text>
        <SheetFooter label="Save" disabled={false} onPress={jest.fn()} />
      </Sheet>
    </SafeAreaProvider>
  );
}

const modal = () => within(screen.UNSAFE_getByType(Modal));
const toastBottom = () => StyleSheet.flatten(modal().getByTestId("toast").props.style).bottom;

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  act(() => Toast.hide());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("shows a toast above its own footer, with an Undo that works", () => {
  const onUndo = jest.fn();
  render(sheet(true));
  act(() => showUndoToast({ text1: "Moved Dried herbs", onUndo }));

  expect(toastBottom()).toBe(FOOTER_TOP + GAP);
  fireEvent.press(modal().getByRole("button", { name: "Undo" }));
  expect(onUndo).toHaveBeenCalledTimes(1);
});

it("keeps the toast above the footer while the keyboard is open", () => {
  const showKeyboard: ((event: KeyboardEvent) => void)[] = [];
  jest.spyOn(Keyboard, "addListener").mockImplementation((event, callback) => {
    if (event === "keyboardWillShow") showKeyboard.push(callback);
    return { remove: jest.fn() } as never;
  });
  render(sheet(true));
  act(() => Toast.show({ type: "error", text1: "Couldn't save your changes" }));
  act(() =>
    showKeyboard.forEach((show) =>
      show({
        duration: 0,
        easing: "keyboard",
        endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 },
      }),
    ),
  );

  expect(toastBottom()).toBe(FOOTER_TOP_OVER_KEYBOARD + GAP);
});

it("leaves the toast to the screen once it closes", () => {
  render(sheet(true));
  act(() => Toast.show({ text1: "Saved" }));
  screen.rerender(sheet(false));

  expect(screen.queryByText("Saved")).toBeNull();
});
