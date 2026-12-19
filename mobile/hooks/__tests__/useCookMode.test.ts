import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { useCookMode, useTimerRemaining } from "@/hooks/useCookMode";
import { useActiveCookStore } from "@/stores/activeCook";
import type { StepTimer } from "@/stores/cookSession";
import type { RecipeSuggestion } from "@/types/recipes";

jest.mock("expo-crypto", () => ({
  randomUUID: () => "11111111-1111-4111-8111-111111111111",
}));
jest.mock("@/lib/cook-timer-alert", () => ({ alertTimerEnded: jest.fn() }));
const mockAwakeTags = new Set<string>();
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: async (tag: string) => {
    mockAwakeTags.add(tag);
  },
  deactivateKeepAwake: async (tag: string) => {
    mockAwakeTags.delete(tag);
  },
}));

const recipe: RecipeSuggestion = {
  recipe_id: "r1",
  title: "Rice",
  cook_time_minutes: 30,
  servings: 2,
  ingredients: [
    { name: "Rice", inventory_item_id: "i1", use_amount: 1, unit: "cup" },
  ],
  steps: [
    { instruction: "Rinse the rice", uses: ["i1"] },
    { instruction: "Simmer\nCover and cook.", minutes: 10, doneness_cue: "Water is gone." },
  ],
  match_percent: 90,
  saves_expiring: [],
};

beforeEach(async () => {
  mockAwakeTags.clear();
  await AsyncStorage.clear();
  useActiveCookStore.getState().leaveScope();
  await useActiveCookStore.getState().hydrate("u1", "h1");
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useCookMode", () => {
  it("keeps the screen awake only while a cook is active", async () => {
    const { unmount } = renderHook(() => useCookMode());
    expect(mockAwakeTags.size).toBe(0);

    await act(async () => {
      await useActiveCookStore.getState().start("u1", "h1", recipe);
    });
    expect(mockAwakeTags.size).toBe(1);

    await act(async () => {
      await useActiveCookStore.getState().clear();
    });
    expect(mockAwakeTags.size).toBe(0);
    unmount();
  });

  it("lets the screen sleep once cook mode closes", async () => {
    await useActiveCookStore.getState().start("u1", "h1", recipe);
    const { unmount } = renderHook(() => useCookMode());
    expect(mockAwakeTags.size).toBe(1);

    unmount();
    expect(mockAwakeTags.size).toBe(0);
  });

  it("returns null with no active cook", () => {
    const { result } = renderHook(() => useCookMode());
    expect(result.current).toBeNull();
  });

  it("shows the active cook's steps one at a time", async () => {
    const { result } = renderHook(() => useCookMode());
    await act(async () => {
      await useActiveCookStore.getState().start("u1", "h1", recipe);
    });

    expect(result.current).toMatchObject({
      stepIndex: 0,
      isFirst: true,
      isLast: false,
      timers: {},
    });
    expect(result.current?.steps.map((step) => step.heading)).toEqual([null, "Simmer"]);
    expect(result.current?.steps[0].uses).toEqual([
      { name: "Rice", amount: "1 cup", prep: null },
    ]);
    expect(result.current?.steps[1].donenessCue).toBe("Water is gone.");

    act(() => result.current?.next());
    expect(result.current).toMatchObject({ stepIndex: 1, isFirst: false, isLast: true });
    act(() => result.current?.back());
    expect(result.current?.stepIndex).toBe(0);
  });

  it("reports a started timer while the cook is on another step", async () => {
    await useActiveCookStore.getState().start("u1", "h1", recipe);
    const { result } = renderHook(() => useCookMode());

    act(() => result.current?.startTimer(1));
    act(() => result.current?.goTo(0));
    expect(result.current?.timers[1]?.state).toBe("running");

    act(() => result.current?.clearTimer(1));
    expect(result.current?.timers).toEqual({});
  });

  it("returns null once the cook ends", async () => {
    await useActiveCookStore.getState().start("u1", "h1", recipe);
    const { result } = renderHook(() => useCookMode());
    expect(result.current).not.toBeNull();
    await act(async () => {
      await useActiveCookStore.getState().clear();
    });
    expect(result.current).toBeNull();
  });
});

describe("useTimerRemaining", () => {
  it("returns null without a timer, the stored time while paused and 0 when done", () => {
    const { result, rerender } = renderHook(
      ({ timer }: { timer: StepTimer | undefined }) => useTimerRemaining(timer),
      { initialProps: { timer: undefined } },
    );
    expect(result.current).toBeNull();
    rerender({ timer: { state: "paused", remainingMs: 4200 } });
    expect(result.current).toBe(4200);
    rerender({ timer: { state: "done" } });
    expect(result.current).toBe(0);
  });

  it("updates a running timer at each whole second and stops at 0", () => {
    jest.useFakeTimers();
    const timer: StepTimer = { state: "running", endsAt: Date.now() + 2500 };
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useTimerRemaining(timer);
    });
    expect(result.current).toBe(2500);

    const before = renders;
    act(() => jest.advanceTimersByTime(499));
    expect(renders).toBe(before);
    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe(2000);
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(1000);
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(0);

    const atEnd = renders;
    act(() => jest.advanceTimersByTime(10_000));
    expect(renders).toBe(atEnd);
  });

  it("stops updating once the timer is paused", () => {
    jest.useFakeTimers();
    let renders = 0;
    const { result, rerender } = renderHook(
      ({ timer }: { timer: StepTimer }) => {
        renders += 1;
        return useTimerRemaining(timer);
      },
      { initialProps: { timer: { state: "running", endsAt: Date.now() + 5000 } } },
    );
    rerender({ timer: { state: "paused", remainingMs: 5000 } });
    const paused = renders;
    act(() => jest.advanceTimersByTime(3000));
    expect(renders).toBe(paused);
    expect(result.current).toBe(5000);
  });
});
