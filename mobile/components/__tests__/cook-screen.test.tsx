import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Keyboard } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { useActiveCookStore } from "@/stores/activeCook";
import { useAuthStore } from "@/stores/auth";
import type { CookPlan } from "@/types/cook";

const mockApiFetch = jest.fn();
const mockRouter = { back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
const mockSavedRows = jest.fn();
const mockInsert = jest.fn();
const mockRpc = jest.fn();
const mockCookEventRow = jest.fn();

function mockTable(table: string) {
  const rows = () =>
    table === "saved_recipes" ? mockSavedRows() : { data: [], error: null };
  const query = {
    select: () => query,
    eq: () => query,
    gt: () => query,
    order: async () => rows(),
    maybeSingle: async () => mockCookEventRow(),
    insert: async (row: unknown) => mockInsert(table, row),
  };
  return query;
}

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ stage: "checklist" }),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => mockTable(table),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));
jest.mock("@/lib/image-api", () => ({
  fetchFoodImage: () => new Promise(() => undefined),
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "11111111-1111-4111-8111-111111111111",
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

import CookScreen from "@/app/cook";

const AUTO_RETURN_WAIT_MS = 2000;

const recipe = {
  recipe_id: "r1",
  title: "Shakshuka",
  cook_time_minutes: 20,
  servings: 2,
  match_percent: 90,
  ingredients: [{ name: "Eggs", inventory_item_id: "eggs", use_amount: 3, unit: "egg" }],
  steps: ["Cook"],
  saves_expiring: [],
};

const plan: CookPlan = {
  foods: [
    {
      food_id: "eggs",
      name: "Eggs",
      stock_base: "each",
      each_label: "egg",
      whole_units_only: true,
      available: 6,
      draw: 3,
      estimated: false,
      rounding_note: null,
      lines: [
        { line: 0, ingredient: "Eggs", recipe_amount: 3, recipe_unit: "egg", mode: "draw", stock_amount: 3 },
      ],
    },
  ],
  untracked: [],
};

function savedRow() {
  return {
    id: "saved-1",
    household_id: "h1",
    recipe_id: "r1",
    recipe,
    saved_by: "u1",
    created_at: "2026-11-17T10:00:00+00:00",
  };
}

function renderCookScreen() {
  mockApiFetch.mockImplementation(async (path: string) =>
    path === "/api/cook/plan" ? { data: plan } : { data: { cook_event_id: "event-1" } },
  );
  const client = new QueryClient({
    // gcTime: 0 stops cache GC timers from keeping Jest alive after the run.
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <QueryClientProvider client={client}>
        <CookScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

async function confirmCook() {
  await screen.findByText("Eggs");
  await waitFor(() =>
    expect(screen.getByTestId("cook-confirm").props.accessibilityState).toMatchObject({
      disabled: false,
    }),
  );
  await act(async () => {
    await fireEvent.press(screen.getByTestId("cook-confirm"));
  });
  await screen.findByText("Nice plate");
}

async function skipWhoAte() {
  await fireEvent.press(screen.getByRole("button", { name: "Skip, just me" }));
  expect(screen.queryByText("Who ate?")).toBeNull();
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSavedRows.mockReturnValue({ data: [], error: null });
  mockRpc.mockResolvedValue({ data: {}, error: null });
  mockInsert.mockImplementation(() => {
    mockSavedRows.mockReturnValue({ data: [savedRow()], error: null });
    return { error: null };
  });
  await AsyncStorage.clear();
  useAuthStore.setState({ user: { id: "u1" } as never, householdId: "h1" });
  await useActiveCookStore.getState().hydrate("u1", "h1");
  await useActiveCookStore.getState().start("u1", "h1", recipe as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  useActiveCookStore.getState().leaveScope();
});

it("shows the success screen after confirming, ends the cook and waits for a choice", async () => {
  await renderCookScreen();

  await confirmCook();
  await skipWhoAte();

  expect(screen.getByText("Your fridge is updated.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save this recipe" })).toBeTruthy();
  expect(useActiveCookStore.getState().activeCook).toBeNull();
  await act(() => new Promise((resolve) => setTimeout(resolve, AUTO_RETURN_WAIT_MS)));
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  expect(mockRouter.back).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole("button", { name: "Done" }));

  expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(tabs)/inventory");
});

it("saves the cooked recipe with its id, then returns to the inventory", async () => {
  await renderCookScreen();
  await confirmCook();
  await skipWhoAte();

  await act(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Save this recipe" }));
  });

  expect(mockInsert).toHaveBeenCalledWith("saved_recipes", {
    household_id: "h1",
    recipe_id: "r1",
    recipe,
    saved_by: "u1",
  });
  expect(await screen.findByText("Saved to your recipes")).toBeTruthy();
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(tabs)/inventory"), {
    timeout: AUTO_RETURN_WAIT_MS,
  });
});

it("returns to the inventory by itself when the recipe was already saved", async () => {
  mockSavedRows.mockReturnValue({ data: [savedRow()], error: null });
  await renderCookScreen();
  await confirmCook();
  await skipWhoAte();

  expect(screen.getByText("Saved to your recipes")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save this recipe" })).toBeNull();
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(tabs)/inventory"), {
    timeout: AUTO_RETURN_WAIT_MS,
  });
  expect(mockInsert).not.toHaveBeenCalled();
});

it("asks who ate after confirming, and Skip keeps the default without a call", async () => {
  await renderCookScreen();
  await confirmCook();

  expect(screen.getByText("Who ate?")).toBeTruthy();
  expect(screen.getByText("Counts toward your stats.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Myself, 1 serving" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Guests, 0 servings" })).toBeTruthy();

  await skipWhoAte();

  expect(mockRpc).not.toHaveBeenCalled();
});

it("closes the keyboard on a backdrop tap, and skips only once it's closed", async () => {
  const keyboardOpen = jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
  const dismiss = jest.spyOn(Keyboard, "dismiss");
  await renderCookScreen();
  await confirmCook();

  const backdrop = () => screen.getByTestId("who-ate-backdrop", { includeHiddenElements: true });

  await fireEvent.press(screen.getByRole("button", { name: "Myself, 1 serving" }));
  await fireEvent.press(backdrop());
  expect(dismiss).toHaveBeenCalled();
  expect(screen.getByText("Who ate?")).toBeTruthy();

  keyboardOpen.mockReturnValue(false);
  await fireEvent.press(backdrop());
  expect(screen.queryByText("Who ate?")).toBeNull();
  expect(mockRpc).not.toHaveBeenCalled();
});

it("skips who ate when an already-confirmed cook's event can't be looked up", async () => {
  await renderCookScreen();
  mockApiFetch.mockImplementation(async (path: string) => {
    if (path === "/api/cook/plan") return { data: plan };
    throw new ApiError(409, "This cook was already confirmed", "COOK_ALREADY_CONFIRMED");
  });
  mockCookEventRow.mockResolvedValue({
    data: null,
    error: { message: "TypeError: Network request failed", code: "" },
  });

  await confirmCook();

  expect(screen.getByText("Your fridge is updated.")).toBeTruthy();
  expect(screen.queryByText("Who ate?")).toBeNull();
});

it("saves typed and stepped servings for the cook event", async () => {
  await renderCookScreen();
  await confirmCook();

  await fireEvent.press(screen.getByRole("button", { name: "Myself, 1 serving" }));
  await fireEvent.changeText(screen.getByLabelText("Myself servings"), "0,75");
  await fireEvent(screen.getByLabelText("Myself servings"), "blur");
  await fireEvent.press(screen.getByRole("button", { name: "More servings for Guests" }));
  await fireEvent.press(screen.getByRole("button", { name: "More servings for Guests" }));
  expect(screen.getByRole("button", { name: "Myself, 0.75 servings" })).toBeTruthy();
  await act(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(mockRpc).toHaveBeenCalledWith("set_cook_eaters", {
    p_cook_event_id: "event-1",
    p_members: [{ user_id: "u1", servings: 0.75 }],
    p_guest_servings: 1,
  });
  expect(screen.queryByText("Who ate?")).toBeNull();
});

it("opens a typed amount empty, so typing replaces it and leaving it keeps it", async () => {
  await renderCookScreen();
  await confirmCook();

  await fireEvent.press(screen.getByRole("button", { name: "Myself, 1 serving" }));
  const field = screen.getByLabelText("Myself servings");
  expect(field.props.value).toBe("");
  expect(field.props.placeholder).toBe("1");
  await fireEvent(field, "blur");

  expect(screen.getByRole("button", { name: "Myself, 1 serving" })).toBeTruthy();
});

it("snaps a typed amount outside 0.01 to 99 to the nearest edge", async () => {
  await renderCookScreen();
  await confirmCook();

  await fireEvent.press(screen.getByRole("button", { name: "Myself, 1 serving" }));
  await fireEvent.changeText(screen.getByLabelText("Myself servings"), "0");
  await fireEvent(screen.getByLabelText("Myself servings"), "blur");
  expect(screen.getByRole("button", { name: "Myself, 0.01 servings" })).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "Guests, 0 servings" }));
  await fireEvent.changeText(screen.getByLabelText("Guests servings"), "150");
  await fireEvent(screen.getByLabelText("Guests servings"), "blur");
  expect(screen.getByRole("button", { name: "Guests, 99 servings" })).toBeTruthy();
});

it("saves no guests after 0 is typed over a guest amount", async () => {
  await renderCookScreen();
  await confirmCook();
  expect(
    screen.getByText("Servings guests ate. Not counted in anyone's stats."),
  ).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "More servings for Guests" }));
  await fireEvent.press(screen.getByRole("button", { name: "Guests, 0.5 servings" }));
  await fireEvent.changeText(screen.getByLabelText("Guests servings"), "0");
  await fireEvent(screen.getByLabelText("Guests servings"), "blur");
  expect(screen.getByRole("button", { name: "Guests, 0 servings" })).toBeTruthy();
  await act(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(mockRpc).toHaveBeenCalledWith("set_cook_eaters", {
    p_cook_event_id: "event-1",
    p_members: [{ user_id: "u1", servings: 1 }],
    p_guest_servings: 0,
  });
});

it("sends one save when Save is tapped twice in one frame", async () => {
  let finish: (value: unknown) => void = () => {};
  mockRpc.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await renderCookScreen();
  await confirmCook();

  const save = screen.getByRole("button", { name: "Save" });
  await fireEvent.press(save);
  await fireEvent.press(save);
  await act(async () => finish({ data: {}, error: null, status: 200 }));

  expect(mockRpc).toHaveBeenCalledTimes(1);
});

it("keeps the sheet open when Skip is tapped in the same frame as Save", async () => {
  let finish: (value: unknown) => void = () => {};
  mockRpc.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await renderCookScreen();
  await confirmCook();

  await fireEvent.press(screen.getByRole("button", { name: "Save" }));
  await fireEvent.press(screen.getByRole("button", { name: "Skip, just me" }));

  expect(screen.getByText("Who ate?")).toBeTruthy();
  await act(async () => finish({ data: {}, error: null, status: 200 }));
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Who ate?")).toBeNull();
});

it("blames the connection when a save never reaches the server", async () => {
  mockRpc.mockResolvedValue({
    data: null,
    error: { message: "TypeError: Network request failed", code: "" },
    status: 0,
  });
  await renderCookScreen();
  await confirmCook();

  await act(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(await screen.findByText("Couldn't save. Check your connection and try again.")).toBeTruthy();
  expect(screen.getByText("Who ate?")).toBeTruthy();
});

it("doesn't blame the connection when the database refuses a save", async () => {
  mockRpc.mockResolvedValue({
    data: null,
    error: { message: "permission denied", code: "42501" },
    status: 403,
  });
  await renderCookScreen();
  await confirmCook();

  await act(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(await screen.findByText("Couldn't save who ate.")).toBeTruthy();
  expect(screen.queryByText(/Check your connection/)).toBeNull();
  expect(screen.getByText("Who ate?")).toBeTruthy();
});

it("can't save when nobody ate", async () => {
  await renderCookScreen();
  await confirmCook();

  await fireEvent.press(screen.getByRole("button", { name: "Fewer servings for Myself" }));
  await fireEvent.press(screen.getByRole("button", { name: "Fewer servings for Myself" }));

  expect(screen.getByRole("button", { name: "Save" }).props.accessibilityState).toMatchObject({
    disabled: true,
  });
});

it("waits for the who-ate sheet before returning by itself", async () => {
  mockSavedRows.mockReturnValue({ data: [savedRow()], error: null });
  jest.useFakeTimers();
  await renderCookScreen();
  await confirmCook();

  await act(async () => jest.advanceTimersByTime(AUTO_RETURN_WAIT_MS));
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();

  await skipWhoAte();
  await act(async () => jest.advanceTimersByTime(AUTO_RETURN_WAIT_MS));

  expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(tabs)/inventory");
});
