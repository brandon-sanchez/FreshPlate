import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CookReadiness } from "@/types/cook";
import type { RecipeSuggestion } from "@/types/recipes";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/image-api", () => ({
  fetchRecipeImage: () => new Promise(() => {}),
  fetchFoodImage: () => new Promise(() => {}),
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@react-navigation/native", () => ({ useIsFocused: () => true }));
jest.mock("@react-navigation/bottom-tabs", () => ({
  useBottomTabBarHeight: () => 80,
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: { householdId: string }) => unknown) =>
    selector({ householdId: "household-1" }),
}));
const mockStart = jest.fn(async () => false);
jest.mock("@/hooks/useActiveCook", () => ({
  useActiveCook: () => ({ start: mockStart, finish: jest.fn(), pending: false }),
  useIsActiveCook: () => false,
}));
const mockInventoryError = { current: false };
jest.mock("@/hooks/useInventoryItems", () => ({
  useInventoryItems: () => ({
    data: [{ id: "eggs" }],
    isPending: false,
    isError: mockInventoryError.current,
  }),
}));
const mockFeed = { current: {} as Record<string, unknown> };
jest.mock("@/hooks/useRecipeFeed", () => ({
  useRecipeFeed: () => mockFeed.current,
}));
const mockSaved = { current: {} as Record<string, unknown> };
jest.mock("@/hooks/useSavedRecipes", () => ({
  useSavedRecipes: () => mockSaved.current,
}));
const mockCounts = { current: new Map<string, number>() };
jest.mock("@/hooks/useCookCounts", () => ({
  useCookCounts: () => ({ data: mockCounts.current }),
}));
const mockReadiness = {
  current: { data: undefined, isError: false } as {
    data: CookReadiness | undefined;
    isError: boolean;
  },
};
const mockReadinessFor = jest.fn();
jest.mock("@/hooks/useRecipeReadiness", () => ({
  useRecipeReadiness: (recipe: RecipeSuggestion | null) => {
    mockReadinessFor(recipe?.recipe_id ?? null);
    return mockReadiness.current;
  },
}));

import RecipesScreen from "@/app/(tabs)/recipes";
import { colors } from "@/constants/theme";

const shakshuka: RecipeSuggestion = {
  recipe_id: "recipe-1",
  title: "Shakshuka",
  cook_time_minutes: 25,
  servings: 2,
  ingredients: [
    { name: "Eggs", inventory_item_id: "eggs", use_amount: 3, unit: "egg" },
    { name: "Butter", inventory_item_id: "butter", use_amount: 20, unit: "g" },
    { name: "Salt", inventory_item_id: null, use_amount: 1, unit: "pinch" },
  ],
  steps: ["Cook it"],
  match_percent: 90,
  saves_expiring: [],
};

const notReady: CookReadiness = {
  ready: false,
  foods: [
    { food_id: "eggs", name: "Eggs", lines: [0], state: "low", available: 1, needed: 3, unit: "egg" },
    { food_id: null, name: "Butter", lines: [1], state: "missing", available: 0, needed: null, unit: null },
  ],
};
const ready: CookReadiness = {
  ready: true,
  foods: [
    { food_id: "eggs", name: "Eggs", lines: [0], state: "ready", available: 6, needed: 3, unit: "egg" },
    { food_id: "butter", name: "Butter", lines: [1], state: "ready", available: 250, needed: 20, unit: "g" },
  ],
};

const uncheckable: CookReadiness = {
  ready: true,
  foods: [
    { food_id: "eggs", name: "Eggs", lines: [0], state: "unknown", available: 6, needed: null, unit: "egg" },
    ready.foods[1],
  ],
};

type Kitchen = { count: number; readiness: CookReadiness | undefined };

function renderRecipes({ count, readiness }: Kitchen) {
  mockFeed.current = {
    recipes: [shakshuka],
    status: "ready",
    isRestoring: false,
    isBootstrapping: false,
    isPrefetching: false,
    prefetchError: null,
    isExhausted: false,
    ending: { kind: "empty", dish: "meal" },
    maybePrefetch: jest.fn(),
  };
  mockSaved.current = {
    data: [
      {
        id: "saved-1",
        household_id: "household-1",
        recipe_id: shakshuka.recipe_id,
        recipe: shakshuka,
        saved_by: "user-1",
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
    isPending: false,
    isError: false,
    savedIds: new Set([shakshuka.recipe_id]),
    isToggling: false,
    toggle: jest.fn(),
  };
  mockCounts.current = new Map(count ? [[shakshuka.recipe_id, count]] : []);
  mockReadiness.current = { data: readiness, isError: false };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const recipesTab = () => (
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
  const { rerender } = render(recipesTab());
  return () => rerender(recipesTab());
}

function openSaved(kitchen: Kitchen) {
  renderRecipes(kitchen);
  fireEvent.press(screen.getByLabelText("Saved recipes"));
}

function openFullRecipe() {
  fireEvent(screen.getByLabelText("View full recipe"), "accessibilityAction", {
    nativeEvent: { actionName: "activate" },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockInventoryError.current = false;
});

it("shows how many times a saved recipe was cooked", () => {
  openSaved({ count: 2, readiness: undefined });

  expect(screen.getByText("Cooked 2×")).toBeTruthy();
});

it("keeps the cookbook label on a recipe never cooked", () => {
  openSaved({ count: 0, readiness: undefined });

  expect(screen.getByText("Household cookbook")).toBeTruthy();
  expect(screen.queryByText(/Cooked/)).toBeNull();
});

it("marks missing and low ingredients and disables Cook Again", () => {
  openSaved({ count: 1, readiness: notReady });
  fireEvent.press(screen.getByLabelText("Open Shakshuka"));

  expect(mockReadinessFor).toHaveBeenLastCalledWith("recipe-1");
  expect(screen.getByText("Low - have 1 egg of 3 eggs")).toBeTruthy();
  expect(screen.getByText("Missing")).toBeTruthy();
  const button = screen.getByTestId("recipe-preview-cook");
  expect(button.props.accessibilityState).toEqual({ disabled: true });
  expect(screen.getByText("Cook Again")).toBeTruthy();
  expect(screen.getByTestId("recipe-preview-cook-note")).toBeTruthy();

  fireEvent.press(button);
  expect(mockStart).not.toHaveBeenCalled();
});

it("enables Cook Again once every tracked ingredient is in stock", () => {
  openSaved({ count: 1, readiness: ready });
  fireEvent.press(screen.getByLabelText("Open Shakshuka"));

  expect(screen.queryByText("Missing")).toBeNull();
  expect(screen.queryByText(/^Low/)).toBeNull();
  fireEvent.press(screen.getByTestId("recipe-preview-cook"));

  expect(mockStart).toHaveBeenCalledWith(shakshuka);
});

it("keeps Cook Again disabled while the check loads", () => {
  openSaved({ count: 1, readiness: undefined });
  fireEvent.press(screen.getByLabelText("Open Shakshuka"));

  expect(screen.getByTestId("recipe-preview-cook").props.accessibilityState).toEqual({ disabled: true });
});

it("gates Cook Again in the full recipe and marks each short ingredient", () => {
  openSaved({ count: 1, readiness: notReady });
  fireEvent.press(screen.getByLabelText("Open Shakshuka"));
  openFullRecipe();

  const button = screen.getByTestId("recipe-cook-action");
  expect(button.props.accessibilityState).toEqual({ disabled: true });
  expect(screen.getByText("Cook Again")).toBeTruthy();
  expect(screen.getByTestId("recipe-cook-note")).toHaveTextContent(
    "Restock what's missing or low to cook this.",
  );
  expect(screen.getAllByText("Low - have 1 egg of 3 eggs")).toHaveLength(1);
  expect(screen.getAllByText("Missing")).toHaveLength(1);

  fireEvent.press(button);
  expect(mockStart).not.toHaveBeenCalled();
});

describe("a recipe opened from For you", () => {
  it("isn't checked against the kitchen until it is opened", () => {
    renderRecipes({ count: 0, readiness: notReady });
    expect(mockReadinessFor).not.toHaveBeenCalledWith("recipe-1");

    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-1"));
    expect(mockReadinessFor).toHaveBeenLastCalledWith("recipe-1");
  });

  it("marks short ingredients and disables Cook this in the preview", () => {
    renderRecipes({ count: 0, readiness: notReady });
    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-1"));

    expect(screen.getByText("Low - have 1 egg of 3 eggs")).toBeTruthy();
    expect(screen.getByText("Missing")).toBeTruthy();
    expect(screen.getByText("Restock what's missing or low to cook this.")).toBeTruthy();
    fireEvent.press(screen.getByText("Cook this"));
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("marks short ingredients and disables Cook this in the full recipe", () => {
    renderRecipes({ count: 0, readiness: notReady });
    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-1"));
    openFullRecipe();

    expect(screen.getByText("Missing")).toBeTruthy();
    expect(screen.getByText("Restock what's missing or low to cook this.")).toBeTruthy();
    fireEvent.press(screen.getByTestId("recipe-cook-action"));
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("closes the preview and starts the cook when everything is in stock", () => {
    renderRecipes({ count: 0, readiness: ready });
    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-1"));
    fireEvent.press(screen.getByTestId("recipe-preview-cook"));

    expect(mockStart).toHaveBeenCalledWith(shakshuka);
    expect(screen.queryByTestId("recipe-preview-cook")).toBeNull();
  });

  it("says an amount can't be checked and still lets the cook start", () => {
    renderRecipes({ count: 0, readiness: uncheckable });
    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-1"));

    expect(screen.getByText("Can't check this one")).toHaveStyle({
      color: colors.light.textMuted,
    });
    fireEvent.press(screen.getByTestId("recipe-preview-cook"));
    expect(mockStart).toHaveBeenCalledWith(shakshuka);
  });

  it("keeps the preview open while the inventory reload behind it fails", () => {
    const refresh = renderRecipes({ count: 0, readiness: ready });
    fireEvent.press(screen.getByTestId("recipe-card-open-recipe-1"));
    mockInventoryError.current = true;
    refresh();
    expect(screen.getByText("Shakshuka")).toBeTruthy();

    fireEvent.press(screen.getByTestId("recipe-ingredients-close"));
    fireEvent.press(screen.getByLabelText("Saved recipes"));
    expect(screen.queryByTestId("recipe-preview-cook")).toBeNull();
  });
});
