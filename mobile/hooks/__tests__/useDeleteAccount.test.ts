import React from "react";
import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApiError } from "@/lib/api";

const mockApiFetch = jest.fn();
const mockSignOut = jest.fn();

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: {
    getState: () => ({ user: { id: "u1" }, signOut: mockSignOut }),
  },
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "id" }));

import { useDeleteAccount } from "@/hooks/useDeleteAccount";

const DEVICE = {
  "freshplate.active-cook.u1.h1": "{}",
  "freshplate.active-cook.u2.h1": "{}",
  "freshplate.recipe-feed-memory": "{}",
  "freshplate.inventory-view": "list",
};
let client: QueryClient;

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(QueryClientProvider, { client }, children);
}

async function deviceKeys() {
  return [...(await AsyncStorage.getAllKeys())].sort();
}

describe("useDeleteAccount", () => {
  beforeEach(async () => {
    // TanStack Query schedules no garbage-collection timer for an infinite
    // gcTime; a finite one would keep the Jest process alive after the run.
    client = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false, gcTime: 0 } },
    });
    client.setQueryData(["inventory", "h1"], [{ id: "lot-1" }]);
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await AsyncStorage.multiSet(Object.entries(DEVICE));
    mockSignOut.mockResolvedValue(undefined);
  });

  it("deletes the account, forgets it on the device and signs out locally", async () => {
    mockApiFetch.mockResolvedValue(null);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockApiFetch).toHaveBeenCalledWith("/api/me", { method: "DELETE" });
    expect(await deviceKeys()).toEqual([
      "freshplate.active-cook.u2.h1",
      "freshplate.inventory-view",
    ]);
    expect(mockSignOut).toHaveBeenCalledWith("local");
    expect(client.getQueryData(["inventory", "h1"])).toBeUndefined();
  });

  it("reports success when only the local sign-out fails", async () => {
    mockApiFetch.mockResolvedValue(null);
    mockSignOut.mockRejectedValue(new Error("storage unavailable"));
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryData(["inventory", "h1"])).toBeUndefined();
    warn.mockRestore();
  });

  it("keeps the user signed in when the server can't delete the account", async () => {
    mockApiFetch.mockRejectedValue(
      new ApiError(503, "Account deletion is unavailable", "ACCOUNT_DELETE_UNAVAILABLE"),
    );
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    result.current.mutate();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe("Account deletion is unavailable");
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(await deviceKeys()).toEqual(Object.keys(DEVICE).sort());
    expect(client.getQueryData(["inventory", "h1"])).toEqual([{ id: "lot-1" }]);
  });
});
