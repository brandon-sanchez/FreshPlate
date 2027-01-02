import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

const mockFocused = { current: true };
jest.mock("expo-router/react-navigation", () => ({
  useIsFocused: () => mockFocused.current,
}));
const mockReducedMotion = { current: true };
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion.current,
}));
jest.mock("@/components/recipe-photo", () => "RecipePhoto");

import RecipeWait from "@/components/fridge-chef/recipe-wait";
import { LOOP_S, tossPeakAt } from "@/lib/chef-motion";
import { SERVE_S } from "@/lib/serve-motion";
import type { RecipeSuggestion } from "@/types/recipes";

const words = () => screen.getByRole("progressbar").props.accessibilityLabel;

const onServed = jest.fn();
const onRetry = jest.fn();
const onEditAnswers = jest.fn();
const recipe = {
  recipe_id: "r1",
  title: "Lemon salmon",
  ingredients: [{ name: "Salmon" }],
} as RecipeSuggestion;

async function renderWait() {
  const wait = (served?: RecipeSuggestion, failed = false) => (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <RecipeWait
        preferences={{ meal: "Dinner" }}
        foods={[]}
        bottomInset={100}
        served={served}
        onServed={onServed}
        failed={failed}
        onRetry={onRetry}
        onEditAnswers={onEditAnswers}
      />
    </SafeAreaProvider>
  );
  const { rerender } = await render(wait());
  return (served?: RecipeSuggestion, failed?: boolean) =>
    rerender(wait(served, failed));
}

const waitUntil = (seconds: number) =>
  act(() => jest.advanceTimersByTime(seconds * 1000));

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Math, "random").mockReturnValue(0);
  mockFocused.current = true;
  mockReducedMotion.current = true;
  onServed.mockClear();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("RecipeWait", () => {
  it("starts with the cook's answers", async () => {
    await renderWait();
    expect(words()).toBe("Cooking up ideas. Looking for dinner");
  });

  it("moves to the next line with Reduce Motion on", async () => {
    await renderWait();
    await waitUntil(tossPeakAt(2) + 0.1);
    expect(words()).toBe("Cooking up ideas. Checking the foods you have");
  });

  it("says a long wait is long", async () => {
    await renderWait();
    await waitUntil(tossPeakAt(5) + 0.1);
    expect(words()).toBe("Still cooking. This is taking longer than usual");
  });

  it("catches up after the cook was on another tab", async () => {
    const refresh = await renderWait();
    mockFocused.current = false;
    await refresh();
    await waitUntil(tossPeakAt(5) + 0.1);
    mockFocused.current = true;
    await refresh();
    expect(words()).toMatch(/^Still cooking/);
  });

  it("keeps the recipes back until the chef has served", async () => {
    mockReducedMotion.current = false;
    const refresh = await renderWait();
    await waitUntil(LOOP_S);
    await refresh(recipe);
    await waitUntil(SERVE_S.grows);
    expect(onServed).not.toHaveBeenCalled();
    await waitUntil(LOOP_S);
    expect(onServed).toHaveBeenCalledTimes(1);
  });

  it("gives way at once when the cook leaves during the finish", async () => {
    mockReducedMotion.current = false;
    const refresh = await renderWait();
    await waitUntil(LOOP_S);
    await refresh(recipe);
    mockFocused.current = false;
    await refresh(recipe);
    expect(onServed).toHaveBeenCalledTimes(1);
  });

  it("says a try failed and offers two ways on", async () => {
    const refresh = await renderWait();
    await refresh(undefined, true);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("We couldn’t make your recipes")).toBeTruthy();
    await fireEvent.press(screen.getByText("Try again"));
    await fireEvent.press(screen.getByText("Change answers"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onEditAnswers).toHaveBeenCalledTimes(1);
  });

  it("gives way at once with Reduce Motion on", async () => {
    const refresh = await renderWait();
    await refresh(recipe);
    expect(onServed).toHaveBeenCalledTimes(1);
  });
});
