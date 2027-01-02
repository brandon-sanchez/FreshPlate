import { act, renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";

const mockPlayer = { play: jest.fn(), seekTo: jest.fn(async () => {}), remove: jest.fn() };
const mockSetMode = jest.fn(async (_mode: object) => {});
jest.mock("expo-audio", () => ({
  createAudioPlayer: () => mockPlayer,
  setAudioModeAsync: (mode: object) => mockSetMode(mode),
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light" },
}));
const mockReducedMotion = { current: false };
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion.current,
}));

import { useWaitCue } from "@/hooks/useWaitCue";
import { SERVE_S } from "@/lib/serve-motion";
import { useRecipeWaitStore, type WaitEnding } from "@/stores/recipeWait";
import type { RecipeSuggestion } from "@/types/recipes";

const recipe = { recipe_id: "r1" } as RecipeSuggestion;
const store = () => useRecipeWaitStore.getState();

async function endWith(ending: WaitEnding) {
  const { rerender } = await renderHook(() => useWaitCue());
  await act(() => store().begin({ startedAt: Date.now(), steps: [] }));
  await act(() => store().end(store().wait!.startedAt, ending));
  return rerender;
}
const pass = (seconds: number) =>
  act(() => jest.advanceTimersByTime(seconds * 1000));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockReducedMotion.current = false;
  useRecipeWaitStore.setState({ wait: null });
});
afterEach(() => jest.useRealTimers());

describe("useWaitCue", () => {
  it("plays the notes and taps as the food lands", async () => {
    await endWith({ kind: "served", at: 1, recipe });
    await pass(1 + SERVE_S.lands - 0.3);
    expect(mockPlayer.play).not.toHaveBeenCalled();
    await pass(0.15);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    await pass(0.2);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("taps without a sound when the recipes fail", async () => {
    await endWith({
      kind: "failed",
      at: 1,
      retry: jest.fn(),
      alreadyShown: false,
    });
    await pass(10);
    expect(mockPlayer.play).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("stays still for a failure the cook has already watched", async () => {
    await endWith({
      kind: "failed",
      at: 1,
      retry: jest.fn(),
      alreadyShown: true,
    });
    await pass(10);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("plays at once with Reduce Motion on", async () => {
    mockReducedMotion.current = true;
    await endWith({ kind: "served", at: 1, recipe });
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("doesn't play again when Reduce Motion is turned on afterward", async () => {
    const rerender = await endWith({ kind: "served", at: 1, recipe });
    await pass(10);
    mockReducedMotion.current = true;
    await rerender({});
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("respects silent mode and leaves music playing", async () => {
    await endWith({ kind: "served", at: 1, recipe });
    expect(mockSetMode).toHaveBeenCalledWith({
      playsInSilentMode: false,
      interruptionMode: "mixWithOthers",
    });
  });
});
