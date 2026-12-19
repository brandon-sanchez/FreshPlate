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
jest.mock("@/hooks/useInventoryItems", () => ({
  useInventoryItems: () => ({ data: [], isPending: false, isError: false }),
}));
jest.mock("@/hooks/useRecipeFeed", () => ({
  useRecipeFeed: () => ({ recipes: [], status: "idle", isRestoring: false }),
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

function openSaved({ count, readiness }: { count: number; readiness: CookReadiness | undefined }) {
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
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, right: 0, bottom: 34, left: 0 },
        }}
      >
        <RecipesScreen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  fireEvent.press(screen.getByText("Saved"));
}

beforeEach(() => jest.clearAllMocks());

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
  fireEvent(screen.getByLabelText("View full recipe"), "accessibilityAction", {
    nativeEvent: { actionName: "activate" },
  });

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
