import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Toast from "@/lib/toast";

const mockSelect = jest.fn();
const mockUpsert = jest.fn();

jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (col: string, value: string) => ({
          maybeSingle: () => mockSelect(table, columns, col, value),
        }),
      }),
      upsert: (row: unknown, options: unknown) => mockUpsert(table, row, options),
    }),
  },
}));
jest.mock("@/lib/toast", () => ({ __esModule: true, default: { show: jest.fn() } }));

const mockUserId = { current: "user-1" as string | null };
jest.mock("@/stores/auth", () => ({
  useAuthStore: jest.fn((selector: (state: { user: { id: string } | null }) => unknown) =>
    selector({ user: mockUserId.current ? { id: mockUserId.current } : null }),
  ),
}));

import { useHomeLayout, useSaveHomeLayout } from "@/hooks/useHomeLayout";

const showToast = Toast.show as jest.Mock;
const LAYOUT = [{ id: "needs_a_look", hidden: false, cards: [{ id: "expired_foods", hidden: false }] }];
let client: QueryClient;

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(QueryClientProvider, { client }, children);
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  mockSelect.mockReset();
  mockUpsert.mockReset();
  showToast.mockReset();
  mockUserId.current = "user-1";
});

describe("useHomeLayout", () => {
  it("loads the signed-in user's saved layout", async () => {
    mockSelect.mockResolvedValue({ data: { layout: LAYOUT }, error: null });

    const { result } = await renderHook(() => useHomeLayout(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(LAYOUT);
    expect(mockSelect).toHaveBeenCalledWith("home_layouts", "layout", "user_id", "user-1");
  });

  it("returns null for a user who never saved a layout", async () => {
    mockSelect.mockResolvedValue({ data: null, error: null });

    const { result } = await renderHook(() => useHomeLayout(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("waits for a signed-in user", async () => {
    mockUserId.current = null;

    const { result } = await renderHook(() => useHomeLayout(), { wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockSelect).not.toHaveBeenCalled();
  });
});

describe("useSaveHomeLayout", () => {
  it("upserts the user's row and shows the new layout right away", async () => {
    mockSelect.mockResolvedValue({ data: null, error: null });
    let finishSave!: (r: { error: null }) => void;
    mockUpsert.mockReturnValue(new Promise((resolve) => (finishSave = resolve)));
    const { result } = await renderHook(() => ({ layout: useHomeLayout(), save: useSaveHomeLayout() }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.layout.isSuccess).toBe(true));

    await act(() => result.current.save.mutate(LAYOUT));

    await waitFor(() => expect(result.current.layout.data).toEqual(LAYOUT));
    expect(mockUpsert).toHaveBeenCalledWith(
      "home_layouts",
      { user_id: "user-1", layout: LAYOUT },
      { onConflict: "user_id" },
    );
    mockSelect.mockResolvedValue({ data: { layout: LAYOUT }, error: null });
    await act(async () => finishSave({ error: null }));
    await waitFor(() => expect(result.current.save.isSuccess).toBe(true));
    expect(showToast).not.toHaveBeenCalled();
  });

  it("restores the previous layout and says so when the save fails", async () => {
    mockSelect.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ error: { message: "offline" } });
    const { result } = await renderHook(() => ({ layout: useHomeLayout(), save: useSaveHomeLayout() }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.layout.isSuccess).toBe(true));

    await act(() => result.current.save.mutate(LAYOUT));

    await waitFor(() => expect(result.current.save.isError).toBe(true));
    expect(result.current.layout.data).toBeNull();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: "error", text1: "Couldn't save your Home layout" }),
    );
  });

  it("refuses to save without a signed-in user", async () => {
    mockUserId.current = null;
    const { result } = await renderHook(() => useSaveHomeLayout(), { wrapper });

    await act(() => result.current.mutate(LAYOUT));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
