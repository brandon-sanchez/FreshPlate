import React from "react";
import { Text } from "react-native";
import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import AddItemScreen from "@/app/add-item";

const mockAdd = jest.fn();
jest.mock("@/hooks/useAddItem", () => ({
  useAddItem: () => ({ isPending: false, mutate: mockAdd }),
  addItemSuccessToast: () => ({}),
  addItemErrorToast: () => ({}),
}));
jest.mock("@/hooks/useFoodCategories", () => ({ useFoodCategories: () => ({ data: [] }) }));
jest.mock("@/hooks/useInventoryItems", () => ({ useInventoryItems: () => ({ data: [] }) }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("@/lib/toast", () => ({ __esModule: true, default: { show: jest.fn() } }));
jest.mock("@/components/BarcodeScanner", () => ({
  __esModule: true,
  default: () => jest.requireActual("react").createElement(jest.requireActual("react-native").Text, null, "Scanner"),
}));
jest.mock("@/components/ItemForm", () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: (input: { name: string }) => void }) => {
    const { Text: MockText } = jest.requireActual("react-native");
    return jest.requireActual("react").createElement(MockText, { onPress: () => onSubmit({ name: "Milk" }) }, "Form");
  },
}));

const page = (name: string) =>
  function TestScreen() {
    return <Text>{name}</Text>;
  };

function renderApp() {
  return renderRouter(
    {
      _layout: () => <Stack />,
      "(tabs)/_layout": () => <Stack />,
      "(tabs)/inventory": page("Inventory screen"),
      "add-item": AddItemScreen,
      "scan-review": page("Review screen"),
    },
    { initialUrl: "/inventory" },
  );
}

it("opens on the scanner for a barcode scan, and switches to typing", async () => {
  await renderApp();
  await act(() => router.push("/add-item?mode=scan"));
  expect(screen.getByText("Scanner")).toBeTruthy();

  await fireEvent.press(screen.getByRole("tab", { name: "Manual" }));
  expect(screen.getByText("Form")).toBeTruthy();
});

it("opens on typing when scan review hands back an unknown barcode", async () => {
  await renderApp();
  await act(() => router.push("/add-item?mode=scan"));
  await act(() => router.push("/scan-review"));
  await act(() => router.dismissTo("/add-item"));
  expect(screen.getByText("Form")).toBeTruthy();
});

it("goes back to the same Inventory after saving, marking what was added", async () => {
  mockAdd.mockImplementation((_input, { onSuccess }) => onSuccess({ id: "lot-1" }));
  const app = await renderApp();
  await act(() => router.push("/add-item"));
  await fireEvent.press(screen.getByText("Form"));

  expect(app.getPathname()).toBe("/inventory");
  expect(app.getSearchParams()).toEqual({ added: "lot-1" });
  expect(router.canGoBack()).toBe(false);
});
