import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import {
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CookReadiness } from "@/types/cook";
import type { RecipeSuggestion } from "@/types/recipes";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/image-api", () => ({
  fetchRecipeImage: () => new Promise(() => {}),
  fetchFoodImage: () => new Promise(() => {}),
}));
const mockFetchReadiness = jest.fn();
jest.mock("@/lib/cook-api", () => ({
  fetchCookReadiness: (...args: unknown[]) => mockFetchReadiness(...args),
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
const mockFocused = { current: true };
jest.mock("@react-navigation/native", () => ({
  useIsFocused: () => mockFocused.current,
}));
jest.mock("@react-navigation/bottom-tabs", () => ({
  useBottomTabBarHeight: () => 80,
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: { householdId: string }) => unknown) =>
    selector({ householdId: "household-1" }),
}));
const mockStart = jest.fn(async (_recipe: RecipeSuggestion) => true);
const mockActiveCook = { current: null as { recipe: RecipeSuggestion } | null };
jest.mock("@/hooks/useActiveCook", () => ({
  useActiveCook: () => ({
    activeCook: mockActiveCook.current,
    start: mockStart,
    pending: false,
  }),
  useIsActiveCook: (recipeId: string | undefined) =>
    recipeId !== undefined &&
    mockActiveCook.current?.recipe.recipe_id === recipeId,
}));
jest.mock("@/hooks/useInventoryItems", () => ({
  useInventoryItems: () => ({
    data: [{ id: "eggs" }],
    isPending: false,
    isError: false,
  }),
}));
const mockFeed = { current: {} as Record<string, unknown> };
jest.mock("@/hooks/useRecipeFeed", () => ({
  useRecipeFeed: () => mockFeed.current,
}));
jest.mock("@/hooks/useSavedRecipes", () => ({
  useSavedRecipes: () => ({
    data: [],
    isPending: false,
    isError: false,
    savedIds: new Set(),
    isToggling: false,
    toggle: jest.fn(),
  }),
}));
jest.mock("@/hooks/useCookCounts", () => ({
  useCookCounts: () => ({ data: new Map() }),
}));

import RecipesScreen from "@/app/(tabs)/recipes";

function recipeOf(id: string, title: string): RecipeSuggestion {
  return {
    recipe_id: id,
    title,
    cook_time_minutes: 25,
    servings: 2,
    ingredients: [
      { name: "Eggs", inventory_item_id: "eggs", use_amount: 3, unit: "egg" },
      { name: "Butter", inventory_item_id: "butter", use_amount: 20, unit: "g" },
    ],
    steps: ["Cook it"],
    match_percent: 90,
    saves_expiring: [],
  };
}
const shakshuka = recipeOf("recipe-1", "Shakshuka");
const omelette = recipeOf("recipe-2", "Omelette");

const eggs = { food_id: "eggs", name: "Eggs", lines: [0], unit: "egg" };
const butter = { food_id: "butter", name: "Butter", lines: [1], unit: "g" };
const covered: CookReadiness = {
  ready: true,
  foods: [
    { ...eggs, state: "ready", available: 6, needed: 3 },
    { ...butter, state: "ready", available: 250, needed: 20 },
  ],
};
const uncheckable: CookReadiness = {
  ready: true,
  foods: [
    { ...eggs, state: "unknown", available: 6, needed: null },
    covered.foods[1],
  ],
};
const short: CookReadiness = {
  ready: false,
  foods: [
    { ...eggs, state: "low", available: 1, needed: 3 },
    { ...butter, state: "missing", available: 0, needed: null, unit: null },
  ],
};

const BEFORE_CHECK_LIMIT_MS = 300;
const LONG_WAIT_MS = 5_000;

function screenUi(client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, right: 0, bottom: 34, left: 0 },
        }}
      >
        <RecipesScreen />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

function renderFeed() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { rerender } = render(screenUi(client));
  return () => rerender(screenUi(client));
}

async function wait(ms = BEFORE_CHECK_LIMIT_MS) {
  await act(() => jest.advanceTimersByTimeAsync(ms));
}

async function releaseSwipe(recipe: RecipeSuggestion, translationX: number) {
  act(() =>
    fireGestureHandler(
      getByGestureTestId(`recipe-card-swipe-${recipe.recipe_id}`),
      [
        { state: State.BEGAN, translationX: 0, velocityX: 0 },
        { state: State.ACTIVE, translationX: translationX / 2, velocityX: 0 },
        { state: State.END, translationX, velocityX: 0 },
      ],
    ),
  );
  // The gesture reports back on the next timer tick, and the screen's update
  // commits only when that act ends.
  await wait(0);
}

async function swipe(recipe: RecipeSuggestion, translationX: number) {
  await releaseSwipe(recipe, translationX);
  await wait();
}

const swipeRight = (recipe: RecipeSuggestion) => swipe(recipe, 140);

async function actOnCard(recipe: RecipeSuggestion, actionName: string) {
  fireEvent(
    screen.getByTestId(`recipe-card-preview-${recipe.recipe_id}`),
    "accessibilityAction",
    { nativeEvent: { actionName } },
  );
  await wait();
}

const cookByScreenReader = (recipe: RecipeSuggestion) =>
  actOnCard(recipe, "Cook this");

function holdChecks() {
  const answers = new Map<string, (readiness: CookReadiness) => void>();
  mockFetchReadiness.mockImplementation(
    ({ recipe_id }: { recipe_id: string }) =>
      new Promise((resolve) => answers.set(recipe_id, resolve)),
  );
  const answerCheck = async (
    recipe: RecipeSuggestion,
    readiness: CookReadiness,
  ) => {
    answers.get(recipe.recipe_id)?.(readiness);
    await wait(0);
    await wait();
  };
  return { answerCheck };
}

const sheetButton = () => screen.queryByTestId("recipe-preview-cook");

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockFocused.current = true;
  mockActiveCook.current = null;
  mockFeed.current = {
    recipes: [shakshuka, omelette],
    status: "ready",
    isRestoring: false,
    isBootstrapping: false,
    isPrefetching: false,
    prefetchError: null,
    isExhausted: false,
    ending: { kind: "empty", dish: "meal" },
    maybePrefetch: jest.fn(),
    dismiss: jest.fn(),
    restore: jest.fn(),
    steer: jest.fn(),
  };
});

afterEach(() => {
  jest.useRealTimers();
});

describe.each([
  ["a right swipe", swipeRight],
  ["the Cook this screen reader action", cookByScreenReader],
])("%s", (_name, cookFromCard) => {
  it("starts the cook when the kitchen covers the recipe", async () => {
    mockFetchReadiness.mockResolvedValue(covered);
    renderFeed();
    await cookFromCard(shakshuka);

    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledWith(shakshuka);
    expect(sheetButton()).toBeNull();
    expect(screen.getByTestId("recipe-cook-action")).toBeTruthy();
  });

  it("starts the cook when an amount can't be checked", async () => {
    mockFetchReadiness.mockResolvedValue(uncheckable);
    renderFeed();
    await cookFromCard(shakshuka);

    expect(mockStart).toHaveBeenCalledWith(shakshuka);
    expect(sheetButton()).toBeNull();
  });

  it("shows what's missing instead of starting", async () => {
    mockFetchReadiness.mockResolvedValue(short);
    renderFeed();
    await cookFromCard(shakshuka);

    expect(screen.getByText("Low - have 1 egg of 3 eggs")).toBeTruthy();
    expect(screen.getByText("Missing")).toBeTruthy();
    expect(screen.getByText("Restock what's missing or low to cook this.")).toBeTruthy();
    expect(sheetButton()?.props.accessibilityState).toEqual({ disabled: true });
    expect(mockFetchReadiness).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId("recipe-ingredients-close"));
    await wait(LONG_WAIT_MS);
    expect(sheetButton()).toBeNull();
    expect(screen.getByTestId("recipe-card-recipe-1")).toBeTruthy();
    expect(mockFeed.current.dismiss).not.toHaveBeenCalled();
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("says so when the kitchen couldn't be checked", async () => {
    mockFetchReadiness.mockRejectedValue(new Error("offline"));
    renderFeed();
    await cookFromCard(shakshuka);

    expect(
      screen.getByText("Couldn't check your kitchen. Try again in a moment."),
    ).toBeTruthy();
    expect(sheetButton()?.props.accessibilityState).toEqual({ disabled: true });
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("reopens the recipe being cooked without a check", async () => {
    mockActiveCook.current = { recipe: shakshuka };
    mockFetchReadiness.mockReturnValue(new Promise(() => {}));
    renderFeed();
    await cookFromCard(shakshuka);

    expect(mockStart).toHaveBeenCalledWith(shakshuka);
    expect(sheetButton()).toBeNull();
  });
});

describe("a slow kitchen check", () => {
  it("opens the recipe to wait in, and leaves starting to its button", async () => {
    const { answerCheck } = holdChecks();
    renderFeed();
    await swipeRight(shakshuka);
    expect(sheetButton()).toBeNull();

    await wait(LONG_WAIT_MS);
    expect(sheetButton()?.props.accessibilityState).toEqual({ disabled: true });
    await answerCheck(shakshuka, covered);
    expect(mockFetchReadiness).toHaveBeenCalledTimes(1);
    expect(mockStart).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId("recipe-preview-cook"));
    await wait();
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it("starts nothing after the person closes the recipe", async () => {
    const { answerCheck } = holdChecks();
    renderFeed();
    await swipeRight(shakshuka);
    await wait(LONG_WAIT_MS);
    fireEvent.press(screen.getByTestId("recipe-ingredients-close"));
    await answerCheck(shakshuka, covered);

    expect(mockStart).not.toHaveBeenCalled();
    expect(sheetButton()).toBeNull();
  });

  it.each<[string, (refresh: () => void) => Promise<void> | void]>([
    ["opens Saved", () => fireEvent.press(screen.getByLabelText("Saved recipes"))],
    [
      "opens the questions",
      () => fireEvent.press(screen.getByText("Ask me questions")),
    ],
    [
      "leaves the Recipes tab",
      (refresh) => {
        mockFocused.current = false;
        refresh();
      },
    ],
    ["discards the card", () => swipe(shakshuka, -140)],
    [
      "discards the card with a screen reader",
      () => actOnCard(shakshuka, "Not this"),
    ],
    [
      "asks for more like another card",
      () => fireEvent.press(screen.getByTestId("recipe-card-more-like-this-recipe-2")),
    ],
  ])("does nothing once the person %s", async (_name, moveOn) => {
    const { answerCheck } = holdChecks();
    const refresh = renderFeed();
    await swipeRight(shakshuka);
    await moveOn(refresh);
    await answerCheck(shakshuka, covered);
    await wait(LONG_WAIT_MS);

    expect(mockStart).not.toHaveBeenCalled();
    expect(sheetButton()).toBeNull();
  });

  it.each([
    ["covered", covered],
    ["short", short],
  ])(
    "does nothing when a %s answer lands while a discarded card is leaving",
    async (_name, readiness) => {
      const { answerCheck } = holdChecks();
      renderFeed();
      await swipeRight(shakshuka);
      await releaseSwipe(shakshuka, -140);
      expect(mockFeed.current.dismiss).not.toHaveBeenCalled();
      await answerCheck(shakshuka, readiness);

      expect(mockFeed.current.dismiss).toHaveBeenCalledWith(["recipe-1"]);
      expect(mockStart).not.toHaveBeenCalled();
      expect(sheetButton()).toBeNull();
    },
  );

  it("still cooks a card swiped while an earlier discard is leaving", async () => {
    const { answerCheck } = holdChecks();
    renderFeed();
    await releaseSwipe(omelette, -140);
    await releaseSwipe(shakshuka, 140);
    await wait();
    expect(mockFeed.current.dismiss).toHaveBeenCalledWith(["recipe-2"]);
    await answerCheck(shakshuka, covered);

    expect(mockStart).toHaveBeenCalledWith(shakshuka);
  });

  it("keeps another recipe open when the person taps it meanwhile", async () => {
    const { answerCheck } = holdChecks();
    renderFeed();
    await swipeRight(shakshuka);
    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-2"));
    await answerCheck(shakshuka, covered);
    await wait(LONG_WAIT_MS);

    expect(screen.getByLabelText("Cook Omelette")).toBeTruthy();
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("starts one cook when the card is swiped twice", async () => {
    const { answerCheck } = holdChecks();
    renderFeed();
    await swipeRight(shakshuka);
    await swipeRight(shakshuka);
    await answerCheck(shakshuka, covered);
    await wait(LONG_WAIT_MS);

    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(sheetButton()).toBeNull();
  });

  it("follows only the last card swiped", async () => {
    const { answerCheck } = holdChecks();
    renderFeed();
    await swipeRight(shakshuka);
    await swipeRight(omelette);
    await answerCheck(shakshuka, covered);
    expect(mockStart).not.toHaveBeenCalled();
    await answerCheck(omelette, short);

    expect(screen.getByLabelText("Cook Omelette")).toBeTruthy();
    expect(screen.queryByLabelText("Cook Shakshuka")).toBeNull();
    expect(mockStart).not.toHaveBeenCalled();
  });
});
