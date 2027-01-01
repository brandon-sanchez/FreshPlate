import React from "react";
import { Button, RefreshControl } from "react-native";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getAnimatedStyle } from "react-native-reanimated";
import { create } from "zustand";

const mockLots = { current: [] as unknown[] };
const mockUsedUp = { current: [] as unknown[] };
const mockFetchMs = { current: 0 };
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: () => Promise.resolve({ error: null }),
    from: (table: string) => {
      const result = async () => {
        await new Promise((resolve) => setTimeout(resolve, mockFetchMs.current));
        const rows = { lots: mockLots.current, recently_used_up: mockUsedUp.current }[table];
        return { data: rows ?? [], error: null };
      };
      return {
        select: () => ({
          eq: () => ({ is: () => ({ order: result }), order: result }),
          then: (...args: Parameters<Promise<unknown>["then"]>) => result().then(...args),
        }),
      };
    },
  },
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: Object.assign(
    (selector: (s: { householdId: string }) => unknown) => selector({ householdId: "household-1" }),
    { getState: () => ({ user: { id: "user-1" }, householdId: "household-1" }) },
  ),
}));

const mockParams = create<{ added?: string }>(() => ({}));
const mockRouter = { push: jest.fn(), setParams: mockParams.setState };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams(),
}));
jest.mock("@react-navigation/bottom-tabs", () => ({ useBottomTabBarHeight: () => 0 }));
jest.mock("@/lib/image-api", () => ({ fetchFoodImage: () => new Promise(() => {}) }));

import InventoryScreen from "@/app/(tabs)/inventory";
import PinnedSectionList from "@/components/PinnedSectionList";
import { useAddItem } from "@/hooks/useAddItem";

function inDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString("en-CA");
}

function lotRow(id: string, name: string, expiration_date: string | null = null) {
  return {
    id,
    quantity: 250,
    expiration_date,
    storage_location: "fridge",
    notes: null,
    added_by: null,
    food: {
      id: `food-${name}`,
      name,
      stock_base: "g",
      each_label: null,
      category: { id: "c-dairy", name: "Dairy", icon: "tint" },
    },
  };
}

const milk = lotRow("milk-1", "Milk");
const butter = lotRow("butter-1", "Butter");

const STEP_MS = 50;

async function advanceInSteps(ms: number) {
  for (let passed = 0; passed < ms; passed += STEP_MS) {
    await act(() => jest.advanceTimersByTimeAsync(STEP_MS));
  }
}

function AddButterForm() {
  const { mutate } = useAddItem();
  const input = {
    name: "Butter",
    category_id: null,
    amount: { stockBase: "g", quantity: 250, package: null },
    expiration_date: null,
    storage_location: "fridge",
    notes: null,
    into_lot_id: "butter-1",
  } as const;
  const showInInventory = (added: { id: string }) => mockParams.setState({ added: added.id });
  return <Button title="Add butter" onPress={() => mutate(input, { onSuccess: showInInventory })} />;
}

async function openInventory() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
  });
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <InventoryScreen />
        <AddButterForm />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await advanceInSteps(100);
}

async function announceAdded(lotId: string) {
  act(() => mockParams.setState({ added: lotId }));
  await advanceInSteps(50);
}

function rowOf(name: string) {
  return screen.getAllByTestId("swipe-row").find((row) => within(row).queryByText(name))!;
}

function glowOpacityOf(name: string): number {
  const glow = within(rowOf(name)).queryByTestId("new-item-glow");
  return glow === null ? 0 : (getAnimatedStyle(glow).opacity as number);
}

async function chooseTab(name: string) {
  fireEvent.press(screen.getByRole("button", { name }));
  await advanceInSteps(400);
}

async function search(text: string) {
  fireEvent.changeText(screen.getByPlaceholderText("Search your fridge"), text);
  await advanceInSteps(300);
}

async function toggleFridge() {
  fireEvent.press(screen.getByRole("button", { name: /^Fridge, / }));
  await advanceInSteps(400);
}

function startRefetch() {
  fireEvent(screen.UNSAFE_getByType(RefreshControl), "refresh");
}

const PLAY_MS = 2100;

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  mockParams.setState({ added: undefined });
  mockLots.current = [milk, butter];
  mockUsedUp.current = [];
  mockFetchMs.current = 0;
});

afterEach(() => jest.useRealTimers());

it("fades a ring in, holds it and fades it out once, on the just-added food's card alone", async () => {
  await openInventory();
  expect(glowOpacityOf("Butter")).toBe(0);

  await announceAdded("butter-1");
  await advanceInSteps(150);
  expect(glowOpacityOf("Butter")).toBeGreaterThan(0);
  expect(glowOpacityOf("Butter")).toBeLessThan(0.5);

  await advanceInSteps(400);
  expect(glowOpacityOf("Butter")).toBe(0.5);
  expect(glowOpacityOf("Milk")).toBe(0);

  await advanceInSteps(PLAY_MS);
  expect(screen.queryByTestId("new-item-glow")).toBeNull();
});

it("keeps the list's row renderer while it plays", async () => {
  await openInventory();
  const rowRenderer = () => screen.UNSAFE_getByType(PinnedSectionList).props.renderItem;
  const before = rowRenderer();

  await announceAdded("butter-1");
  expect(rowRenderer()).toBe(before);
  await advanceInSteps(PLAY_MS);
  expect(rowRenderer()).toBe(before);
});

const CHANGES: [string, () => Promise<void>][] = [
  [
    "switching the grouping and back",
    async () => {
      await chooseTab("Category");
      expect(glowOpacityOf("Butter")).toBe(0);
      await chooseTab("Location");
    },
  ],
  [
    "clearing a search",
    async () => {
      await search("milk");
      expect(screen.queryByText("Butter")).toBeNull();
      await search("");
    },
  ],
  [
    "closing and opening its section",
    async () => {
      await toggleFridge();
      expect(screen.queryByText("Butter")).toBeNull();
      await toggleFridge();
    },
  ],
];

it.each(CHANGES)("never glows again after %s", async (_, change) => {
  await openInventory();
  await announceAdded("butter-1");
  await advanceInSteps(PLAY_MS);

  await change();

  expect(glowOpacityOf("Butter")).toBe(0);
});

it.each(CHANGES)("doesn't start over when %s cuts it short", async (_, change) => {
  await openInventory();
  await announceAdded("butter-1");
  await advanceInSteps(500);
  expect(glowOpacityOf("Butter")).toBe(0.5);

  await change();

  expect(glowOpacityOf("Butter")).toBe(0);
});

it("glows again when the same batch is added to later", async () => {
  await openInventory();
  await announceAdded("butter-1");
  await advanceInSteps(PLAY_MS);

  await announceAdded("butter-1");
  await advanceInSteps(500);

  expect(glowOpacityOf("Butter")).toBe(0.5);
});

it("opens a closed section for the just-added food, then leaves it closed once it is closed", async () => {
  await openInventory();
  await toggleFridge();
  expect(screen.queryByText("Butter")).toBeNull();

  await announceAdded("butter-1");
  await advanceInSteps(500);
  expect(glowOpacityOf("Butter")).toBe(0.5);

  await toggleFridge();
  expect(screen.queryByText("Butter")).toBeNull();
});

it("keeps a section closed when it is closed before the just-added food arrives", async () => {
  mockLots.current = [milk];
  await openInventory();
  mockFetchMs.current = 1000;
  mockLots.current = [milk, butter];
  startRefetch();
  await announceAdded("butter-1");

  await toggleFridge();
  await advanceInSteps(1000);

  expect(screen.getByRole("button", { name: "Fridge, 2 items" })).toBeTruthy();
  expect(screen.queryByText("Butter")).toBeNull();
});

it("keeps a section closed when it is closed before the list reaches the just-added food's card", async () => {
  const foods = Array.from({ length: 40 }, (_, i) => lotRow(`lot-${i}`, `Apple ${i}`));
  mockLots.current = [...foods, butter];
  await openInventory();
  act(() => mockParams.setState({ added: "butter-1" }));
  expect(screen.queryByText("Butter")).toBeNull();

  fireEvent.press(screen.getByRole("button", { name: "Fridge, 41 items" }));
  await search("apple");

  expect(screen.queryByText(/^Apple/)).toBeNull();
});

it("waits for the refetch, then glows where the just-added food lands", async () => {
  await AsyncStorage.setItem("freshplate.inventory-view", JSON.stringify({ groupBy: "Urgency" }));
  mockLots.current = [lotRow("butter-1", "Butter", inDays(30))];
  await openInventory();
  mockFetchMs.current = 300;
  mockLots.current = [lotRow("butter-1", "Butter", inDays(4))];
  fireEvent.press(screen.getByRole("button", { name: "Add butter" }));
  await advanceInSteps(100);
  expect(screen.getByRole("button", { name: "Fresh, 1 item", expanded: false })).toBeTruthy();

  await advanceInSteps(850);

  expect(screen.getByRole("button", { name: "This week, 1 item" })).toBeTruthy();
  expect(glowOpacityOf("Butter")).toBe(0.5);
});

it("opens the just-added food's section in the saved grouping when that loads after the foods", async () => {
  const savedView = JSON.stringify({ groupBy: "Urgency" });
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return savedView;
  });
  mockLots.current = [lotRow("butter-1", "Butter", inDays(30))];
  mockParams.setState({ added: "butter-1" });
  await openInventory();
  await advanceInSteps(750);

  expect(screen.getByRole("button", { name: "Fresh, 1 item", expanded: true })).toBeTruthy();
  expect(glowOpacityOf("Butter")).toBe(0.5);
});

it.each([
  [3500, 0.5],
  [4100, 0],
])("after a card takes %d ms to appear, its glow peaks at %d", async (fetchMs, peak) => {
  mockLots.current = [milk];
  await openInventory();
  mockFetchMs.current = fetchMs;
  mockLots.current = [milk, butter];
  startRefetch();
  await announceAdded("butter-1");

  await advanceInSteps(fetchMs + 550);

  expect(glowOpacityOf("Butter")).toBe(peak);
});

it("glows on a food restored from Recently used up", async () => {
  mockLots.current = [milk];
  mockUsedUp.current = [
    {
      lot_id: "butter-1",
      food_id: "food-Butter",
      name: "Butter",
      stock_base: "g",
      each_label: null,
      whole_units_only: false,
      depleted_at: new Date().toISOString(),
    },
  ];
  await openInventory();
  fireEvent.press(screen.getByRole("button", { name: "Recently used up, 1 food" }));
  fireEvent.press(screen.getByRole("button", { name: "Restore Butter" }));
  fireEvent.changeText(screen.getByLabelText("Amount of Butter left, in g"), "250");

  mockLots.current = [milk, butter];
  mockUsedUp.current = [];
  fireEvent.press(screen.getByRole("button", { name: "Confirm restoring Butter" }));
  await advanceInSteps(600);

  expect(glowOpacityOf("Butter")).toBeGreaterThan(0);
});
