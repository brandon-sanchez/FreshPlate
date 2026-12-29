import React from "react";
import { act, render, screen } from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";

type Result = { data: unknown; error: unknown };
type Deferred = { promise: Promise<Result>; resolve: (r: Result) => void };

function deferred(): Deferred {
  let resolve!: (r: Result) => void;
  const promise = new Promise<Result>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const mockProfile = { current: deferred() };
const mockLots = { current: deferred() };
const mockLayout = { current: deferred() };
const mockSubUnits = { current: deferred() };
const mockApiFetch = jest.fn((_path: string) => new Promise(() => {}));

jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle: () => mockProfile.current.promise }) }) };
      }
      if (table === "home_layouts") {
        return { select: () => ({ eq: () => ({ maybeSingle: () => mockLayout.current.promise }) }) };
      }
      if (table === "food_units") {
        return { select: () => ({ eq: () => mockSubUnits.current.promise }) };
      }
      return {
        select: () => ({
          eq: () => ({ is: () => ({ order: () => mockLots.current.promise }) }),
        }),
      };
    },
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiFetch: (path: string) => mockApiFetch(path),
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: object) => unknown) =>
    selector({ user: { id: "user-1", user_metadata: {} }, householdId: "household-1" }),
  firstNameFromMetadata: () => null,
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@react-navigation/bottom-tabs", () => ({ useBottomTabBarHeight: () => 0 }));
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));

import HomeScreen from "@/app/(tabs)/index";

function inDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function lotRow(id: string, foodId: string, name: string, days: number, storage_location: string) {
  return {
    id,
    quantity: 1,
    initial_quantity: null,
    is_estimate: false,
    expiration_date: inDays(days),
    storage_location,
    notes: null,
    added_by: null,
    opened_at: null,
    created_at: "2026-11-01T12:00:00+00:00",
    updated_at: "2026-11-01T12:00:00+00:00",
    food: {
      id: foodId,
      name,
      stock_base: "g",
      each_label: null,
      whole_units_only: false,
      category: null,
    },
  };
}

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <HomeScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

async function settle(target: Deferred, result: Result) {
  await act(async () => {
    target.resolve(result);
    await target.promise;
  });
}

const PROFILE = { data: { id: "user-1", display_name: "Sam Cook", avatar_url: null }, error: null };
const NO_SAVED_LAYOUT = { data: null, error: null };
const NO_SUB_UNITS = { data: [], error: null };

async function settleAll(lots: Result, layout: Result = NO_SAVED_LAYOUT) {
  await settle(mockProfile.current, PROFILE);
  await settle(mockLayout.current, layout);
  await settle(mockLots.current, lots);
  await settle(mockSubUnits.current, NO_SUB_UNITS);
}

beforeEach(() => {
  mockProfile.current = deferred();
  mockLots.current = deferred();
  mockLayout.current = deferred();
  mockSubUnits.current = deferred();
  mockApiFetch.mockClear();
});

it("holds a skeleton instead of a made-up name or empty rows while Home loads", () => {
  renderHome();

  expect(screen.getByLabelText("Loading your kitchen")).toBeTruthy();
  expect(screen.getByLabelText("Loading your name")).toBeTruthy();
  expect(screen.queryByText("Set your name")).toBeNull();
  expect(screen.queryByText("Your fridge is in good shape")).toBeNull();
});

it("waits for the saved layout before drawing rows", async () => {
  renderHome();
  await settle(mockProfile.current, PROFILE);
  await settle(mockLots.current, { data: [lotRow("cream-1", "cream", "Sour cream", -1, "fridge")], error: null });

  expect(screen.getByLabelText("Loading your kitchen")).toBeTruthy();
  expect(screen.queryByText(/expired/)).toBeNull();

  await settle(mockLayout.current, NO_SAVED_LAYOUT);
  await settle(mockSubUnits.current, NO_SUB_UNITS);

  expect(await screen.findByRole("link", { name: "1 food has expired. Review" })).toBeTruthy();
});

it("puts the text box first, then the default rows", async () => {
  renderHome();
  await settleAll({
    data: [
      lotRow("milk-1", "milk", "Milk", 3, "fridge"),
      lotRow("cream-1", "cream", "Sour cream", -1, "fridge"),
    ],
    error: null,
  });

  expect(await screen.findByRole("link", { name: "1 food has expired. Review" })).toBeTruthy();
  expect(screen.getByText("Sam")).toBeTruthy();
  expect(screen.getByLabelText("What do you want to cook?")).toBeTruthy();
  expect(screen.queryByText("Milk")).toBeNull();
  expect(screen.queryByText("Something quick with chicken")).toBeNull();
  expect(screen.queryByText("In kitchen")).toBeNull();
});

it("shows the foods to use within two days sideways, soonest first, above the expired count", async () => {
  renderHome();
  await settleAll({
    data: [
      lotRow("yogurt-1", "yogurt", "Greek yogurt", 2, "fridge"),
      lotRow("berries-1", "berries", "Strawberries", 0, "fridge"),
      lotRow("milk-1", "milk", "Milk", 3, "fridge"),
      lotRow("rice-1", "rice", "Fried rice", 1, "fridge"),
      lotRow("cream-1", "cream", "Sour cream", -1, "fridge"),
      lotRow("cream-2", "cream", "Sour cream", -3, "fridge"),
    ],
    error: null,
  });

  expect(await screen.findByLabelText("Foods to use soon")).toBeTruthy();
  expect(screen.getAllByTestId(/^use-soon-/).map((tile) => tile.props.testID)).toEqual([
    "use-soon-berries",
    "use-soon-rice",
    "use-soon-yogurt",
  ]);
  expect(screen.getByText("Use today")).toBeTruthy();
  expect(screen.getByRole("link", { name: "1 food has expired. Review" })).toBeTruthy();
});

it("shows a food's good batch to use soon and leaves its expired batch to the expired count", async () => {
  renderHome();
  await settleAll({
    data: [
      { ...lotRow("milk-old", "milk", "Milk", -2, "freezer"), quantity: 200 },
      { ...lotRow("milk-new", "milk", "Milk", 1, "fridge"), quantity: 300 },
    ],
    error: null,
  });

  const tile = await screen.findByTestId("use-soon-milk");
  expect(tile.props.accessibilityLabel).toBe("Milk, Use in 1 day, 300 g · Fridge");
  expect(screen.getByRole("link", { name: "1 food has expired. Review" })).toBeTruthy();
});

it("shows only the batches due soon on a food's use-soon tile", async () => {
  renderHome();
  await settleAll({
    data: [
      { ...lotRow("milk-soon", "milk", "Milk", 1, "fridge"), quantity: 300 },
      { ...lotRow("milk-later", "milk", "Milk", 10, "pantry"), quantity: 400 },
    ],
    error: null,
  });

  const tile = await screen.findByTestId("use-soon-milk");
  expect(tile.props.accessibilityLabel).toBe("Milk, Use in 1 day, 300 g · Fridge");
});

it("counts every expired food on the one line that opens the review", async () => {
  renderHome();
  await settleAll({
    data: [
      lotRow("cream-1", "cream", "Sour cream", -1, "fridge"),
      lotRow("rice-1", "rice", "Fried rice", -4, "fridge"),
    ],
    error: null,
  });

  expect(await screen.findByRole("link", { name: "2 foods have expired. Review" })).toBeTruthy();
});

it("hides a row the user switched off", async () => {
  renderHome();
  await settleAll(
    { data: [lotRow("cream-1", "cream", "Sour cream", -1, "fridge")], error: null },
    {
      data: {
        layout: [{ id: "needs_a_look", hidden: true, cards: [{ id: "expired_foods", hidden: false }] }],
      },
      error: null,
    },
  );

  expect(await screen.findByText("Your fridge is in good shape")).toBeTruthy();
  expect(screen.queryByText(/expired/)).toBeNull();
});

it("skips a row whose only card has nothing to show", async () => {
  renderHome();
  await settleAll({ data: [lotRow("milk-1", "milk", "Milk", 3, "fridge")], error: null });

  expect(await screen.findByText("Your fridge is in good shape")).toBeTruthy();
  expect(screen.queryByText(/expired/)).toBeNull();
});

it("falls back to the default layout when the saved one fails to load", async () => {
  renderHome();
  await settleAll(
    { data: [lotRow("cream-1", "cream", "Sour cream", -1, "fridge")], error: null },
    { data: null, error: new Error("offline") },
  );

  expect(await screen.findByRole("link", { name: "1 food has expired. Review" })).toBeTruthy();
});

it("only looks up stored food photos on open and never asks to generate one", async () => {
  renderHome();
  await settleAll({
    data: [
      lotRow("cream-1", "cream", "Sour cream", -1, "fridge"),
      lotRow("milk-1", "milk", "Milk", 1, "fridge"),
    ],
    error: null,
  });
  await screen.findByLabelText("Foods to use soon");
  await screen.findByRole("link", { name: "1 food has expired. Review" });

  const paths = mockApiFetch.mock.calls.map(([path]) => path).sort();
  expect(paths).toEqual([
    "/api/images/foods/milk?generate=false",
  ]);
});

it("offers to set a name only after the profile loads without one", async () => {
  renderHome();
  await settle(mockLayout.current, NO_SAVED_LAYOUT);
  await settle(mockLots.current, { data: [], error: null });
  expect(await screen.findByText("Your fridge is in good shape")).toBeTruthy();
  expect(screen.queryByText("Set your name")).toBeNull();

  await settle(mockProfile.current, {
    data: { id: "user-1", display_name: null, avatar_url: null },
    error: null,
  });

  expect(await screen.findByText("Set your name")).toBeTruthy();
});

it("offers a retry instead of rows when the kitchen fails to load", async () => {
  renderHome();
  await settleAll({ data: null, error: new Error("offline") });

  expect(await screen.findByText("Try again")).toBeTruthy();
  expect(screen.queryByText("Your fridge is in good shape")).toBeNull();
});

it("keeps an opaque strip under the status bar while the content scrolls", () => {
  renderHome();

  const backdrop = screen.getByTestId("status-bar-backdrop");

  expect(StyleSheet.flatten(backdrop.props.style)).toMatchObject({
    height: 44,
    backgroundColor: expect.any(String),
  });
  expect(screen.UNSAFE_getAllByType(ScrollView)[0].props.stickyHeaderIndices).toEqual([0]);
});
