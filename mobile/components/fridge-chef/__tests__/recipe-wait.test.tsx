import { act, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

const mockFocused = { current: true };
jest.mock("expo-router/react-navigation", () => ({
  useIsFocused: () => mockFocused.current,
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));

import RecipeWait from "@/components/fridge-chef/recipe-wait";
import { tossPeakAt } from "@/lib/chef-motion";

const words = () => screen.getByRole("progressbar").props.accessibilityLabel;

async function renderWait() {
  const wait = (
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
      />
    </SafeAreaProvider>
  );
  const { rerender } = await render(wait);
  return () => rerender(wait);
}

const waitUntil = (seconds: number) =>
  act(() => jest.advanceTimersByTime(seconds * 1000));

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Math, "random").mockReturnValue(0);
  mockFocused.current = true;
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
});
