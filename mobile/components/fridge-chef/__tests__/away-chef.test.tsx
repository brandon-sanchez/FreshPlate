import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

const mockSegments = { current: ["(tabs)", "index"] };
const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useSegments: () => mockSegments.current,
  router: { navigate: (href: string) => mockNavigate(href) },
}));
jest.mock("@/components/glass-tab-bar", () => ({ tabBarTop: () => 90 }));
jest.mock("@/components/recipe-photo", () => "RecipePhoto");
const mockReducedMotion = { current: true };
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion.current,
}));

import AwayChef from "@/components/fridge-chef/away-chef";
import { planWait } from "@/lib/wait-plan";
import { useRecipeWaitStore } from "@/stores/recipeWait";
import type { RecipeSuggestion } from "@/types/recipes";

const store = () => useRecipeWaitStore.getState();
const recipe = {
  recipe_id: "r1",
  title: "Lemon salmon",
  ingredients: [{ name: "Salmon" }],
} as RecipeSuggestion;

const app = () => (
  <SafeAreaProvider
    initialMetrics={{
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 44, right: 0, bottom: 34, left: 0 },
    }}
  >
    <AwayChef />
  </SafeAreaProvider>
);
const begin = () =>
  act(() =>
    store().begin({
      startedAt: Date.now(),
      steps: planWait({ preferences: {}, foods: [] }),
    }),
  );
const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const chef = () => screen.queryByLabelText("Cooking up recipes. Go back to the chef");

beforeEach(() => {
  jest.useFakeTimers();
  mockSegments.current = ["(tabs)", "index"];
  mockReducedMotion.current = true;
  mockNavigate.mockClear();
  useRecipeWaitStore.setState({ wait: null });
});
afterEach(() => jest.useRealTimers());

describe("AwayChef", () => {
  it("shows the chef on another tab and goes back to Recipes", async () => {
    await render(app());
    expect(chef()).toBeNull();
    await begin();
    await fireEvent.press(chef()!);
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/recipes");
  });

  it("stays out of the way on the Recipes tab", async () => {
    mockSegments.current = ["(tabs)", "recipes"];
    await render(app());
    await begin();
    expect(chef()).toBeNull();
  });

  it("stays out of the way when a screen covers the Recipes tab", async () => {
    mockSegments.current = ["(tabs)", "recipes"];
    const { rerender } = await render(app());
    await begin();
    mockSegments.current = ["cook"];
    await rerender(app());
    expect(chef()).toBeNull();
  });

  it("says the recipes are ready until the cook opens Recipes", async () => {
    const { rerender } = await render(app());
    await begin();
    await act(() => store().end(store().wait!.startedAt, { kind: "served", at: 0, recipe }));
    await pass(50);
    await fireEvent.press(screen.getByLabelText("Your recipes are ready. See them"));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    mockSegments.current = ["(tabs)", "recipes"];
    await rerender(app());
    expect(store().wait).toBeNull();
  });

  it("opens the recipe from the plate once, however often it is pressed", async () => {
    mockReducedMotion.current = false;
    await render(app());
    await begin();
    await act(() => store().end(store().wait!.startedAt, { kind: "served", at: 0, recipe }));
    await pass(4000);
    const label = screen.getByTestId("recipes-ready");
    await fireEvent.press(label);
    await fireEvent.press(label);
    await pass(2000);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(store().wait).toBeNull();
  });

  it("lets the cook try again after a failure", async () => {
    const retry = jest.fn();
    await render(app());
    await begin();
    await act(() => store().end(store().wait!.startedAt, { kind: "failed", at: 0, retry, alreadyShown: false }));
    await fireEvent.press(screen.getByLabelText("Try again"));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
