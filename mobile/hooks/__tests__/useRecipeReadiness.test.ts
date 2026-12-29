import React from "react";
import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RecipeSuggestion } from "@/types/recipes";

const mockApiFetch = jest.fn();

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (state: { householdId: string | null }) => unknown) =>
    selector({ householdId: "household-a" }),
}));

import { useRecipeReadiness } from "@/hooks/useRecipeReadiness";

const recipe = {
  recipe_id: "r1",
  title: "Shakshuka",
  cook_time_minutes: 20,
  servings: 2,
  match_percent: 90,
  ingredients: [{ name: "Eggs", inventory_item_id: "eggs", use_amount: 3, unit: "egg" }],
  steps: ["Cook"],
  saves_expiring: [],
} as RecipeSuggestion;

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return React.createElement(QueryClientProvider, { client }, children);
}

describe("useRecipeReadiness", () => {
  beforeEach(() => jest.clearAllMocks());

  it("checks the saved recipe against the household's stock", async () => {
    const readiness = { ready: true, foods: [] };
    mockApiFetch.mockResolvedValue({ data: readiness });

    const { result } = renderHook(() => useRecipeReadiness(recipe), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(readiness));
    expect(mockApiFetch).toHaveBeenCalledWith("/api/cook/readiness", {
      method: "POST",
      body: JSON.stringify({
        household_id: "household-a",
        recipe_id: "r1",
        ingredients: recipe.ingredients,
      }),
    });
  });

  it("checks nothing while no recipe is shown", () => {
    const { result } = renderHook(() => useRecipeReadiness(null), { wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it("checks stock again instead of showing the last answer when a recipe reopens", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const shared = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client }, children);
    mockApiFetch.mockResolvedValueOnce({ data: { ready: true, foods: [] } });
    const { result, rerender } = renderHook(
      ({ shown }: { shown: RecipeSuggestion | null }) => useRecipeReadiness(shown),
      { wrapper: shared, initialProps: { shown: recipe as RecipeSuggestion | null } },
    );
    await waitFor(() => expect(result.current.data?.ready).toBe(true));

    rerender({ shown: null });
    await waitFor(() =>
      expect(
        client.getQueryCache().find({ queryKey: ["recipe-readiness", "household-a", "r1"] }),
      ).toBeUndefined(),
    );
    mockApiFetch.mockReturnValueOnce(new Promise(() => {}));
    rerender({ shown: recipe });

    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });
});
