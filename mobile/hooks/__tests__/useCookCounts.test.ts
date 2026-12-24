import React from "react";
import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockEq = jest.fn();
const mockSelect = jest.fn(() => ({ eq: mockEq }));
const mockFrom = jest.fn((_table: string) => ({ select: mockSelect }));
const household = { current: "household-a" as string | null };

jest.mock("@/lib/supabase", () => ({
  supabase: { from: (table: string) => mockFrom(table) },
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (state: { householdId: string | null }) => unknown) =>
    selector({ householdId: household.current }),
}));

import { useCookCounts } from "@/hooks/useCookCounts";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return React.createElement(QueryClientProvider, { client }, children);
}

describe("useCookCounts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    household.current = "household-a";
  });

  it("counts the household's cook events by recipe id", async () => {
    mockEq.mockResolvedValue({
      data: [{ recipe_id: "r1" }, { recipe_id: "r2" }, { recipe_id: "r1" }],
      error: null,
    });

    const { result } = renderHook(() => useCookCounts(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockFrom).toHaveBeenCalledWith("cook_events");
    expect(mockSelect).toHaveBeenCalledWith("recipe_id");
    expect(mockEq).toHaveBeenCalledWith("household_id", "household-a");
    expect([...result.current.data!]).toEqual([
      ["r1", 2],
      ["r2", 1],
    ]);
  });

  it("fails on a read error or a malformed row", async () => {
    mockEq.mockResolvedValueOnce({ data: null, error: new Error("down") });
    const failed = renderHook(() => useCookCounts(), { wrapper });
    await waitFor(() => expect(failed.result.current.isError).toBe(true));

    mockEq.mockResolvedValueOnce({ data: [{ recipe_id: 7 }], error: null });
    const malformed = renderHook(() => useCookCounts(), { wrapper });
    await waitFor(() => expect(malformed.result.current.isError).toBe(true));
  });

  it("reads nothing while signed out", () => {
    household.current = null;

    const { result } = renderHook(() => useCookCounts(), { wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
