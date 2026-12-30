import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Modal } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import AsyncStorage from "@react-native-async-storage/async-storage";
import RecipeIngredientsSheet from "@/components/recipe-ingredients-sheet";
import { useActiveCookStore } from "@/stores/activeCook";

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "11111111-1111-4111-8111-111111111111",
}));
const mockFetchRecipeImage = jest.fn();
const mockFetchFoodImage = jest.fn();
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/image-api", () => ({
  fetchRecipeImage: (...args: unknown[]) => mockFetchRecipeImage(...args),
  fetchFoodImage: (...args: unknown[]) => mockFetchFoodImage(...args),
}));

function readyFoodPhoto(foodId: unknown) {
  return Promise.resolve({
    status: "ready",
    image_key: `ingredient:${String(foodId)}`,
    url: `https://storage.test/${String(foodId)}.webp?token=1`,
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    reason: null,
  });
}

const readyPhoto = {
  status: "ready",
  image_key: "recipe:photo",
  url: "https://storage.test/photo.webp?token=1",
  expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  reason: null,
};

const recipe = {
  recipe_id: "r1",
  title: "Pasta",
  cook_time_minutes: 20,
  servings: 2,
  match_percent: 90,
  saves_expiring: [],
  ingredients: [
    { name: "Tomato", inventory_item_id: "t1", use_amount: 2, unit: "each" },
    { name: "Olive oil", inventory_item_id: null, use_amount: 1, unit: "tbsp" },
  ],
  steps: ["Boil pasta", "Add tomato"],
};
function queryWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return function QueryWrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}
const renderSheet = (
  onOpenDetail = jest.fn(),
  onClose = jest.fn(),
  onCook = jest.fn(),
) =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <RecipeIngredientsSheet
        recipe={recipe}
        onClose={onClose}
        onOpenDetail={onOpenDetail}
        onCook={onCook}
      />
    </SafeAreaProvider>,
    { wrapper: queryWrapper() },
  );

type Screen = ReturnType<typeof renderSheet>;

function layOut(screen: Screen) {
  fireEvent(screen.getByTestId("recipe-preview-sheet"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 820 } },
  });
  act(() => jest.advanceTimersByTime(500));
}

// iOS reports that the screen is gone, and the sheet's choice runs then.
function settle(screen: Screen) {
  act(() => jest.advanceTimersByTime(1000));
  fireEvent(screen.UNSAFE_getByType(Modal), "dismiss");
}

async function startCooking(target: typeof recipe) {
  await useActiveCookStore.getState().hydrate("u1", "h1");
  await useActiveCookStore.getState().start("u1", "h1", target);
}

describe("recipe preview sheet", () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    mockFetchRecipeImage.mockReset();
    mockFetchRecipeImage.mockReturnValue(new Promise(() => {}));
    await AsyncStorage.clear();
    mockFetchFoodImage.mockReset();
    mockFetchFoodImage.mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    act(() => useActiveCookStore.getState().leaveScope());
    jest.useRealTimers();
  });

  it("shows the recipe photo above the ingredients", async () => {
    mockFetchRecipeImage.mockResolvedValue(readyPhoto);
    const screen = renderSheet();
    expect(await screen.findByLabelText("Photo of Pasta")).toBeTruthy();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf("Photo of Pasta")).toBeLessThan(
      tree.indexOf('"Tomato"'),
    );
  });

  it("puts the Ingredients heading under the photo, title and time, above the first ingredient", async () => {
    mockFetchRecipeImage.mockResolvedValue(readyPhoto);
    const screen = renderSheet();
    await screen.findByLabelText("Photo of Pasta");
    const tree = JSON.stringify(screen.toJSON());
    const heading = tree.indexOf('"Ingredients"');

    expect(heading).toBeGreaterThan(tree.indexOf("Photo of Pasta"));
    expect(heading).toBeGreaterThan(tree.indexOf("recipe-preview-facts"));
    expect(heading).toBeLessThan(tree.indexOf('"Tomato"'));
  });

  it("shows each ingredient's photo beside its name", async () => {
    mockFetchFoodImage.mockImplementation(readyFoodPhoto);
    const screen = renderSheet();
    expect(
      await screen.findByTestId("food-photo-image", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(mockFetchFoodImage.mock.calls[0][0]).toBe("t1");
  });

  it("renders the payload and expands from the accessible button", () => {
    const onOpen = jest.fn();
    const screen = renderSheet(onOpen);
    expect(screen.getByText("Pasta")).toBeTruthy();
    expect(screen.getByTestId("recipe-preview-facts")).toHaveTextContent(
      "20 min · Serves 2",
    );
    expect(screen.getByText("Tomato")).toBeTruthy();
    expect(screen.getAllByText("2")).not.toHaveLength(0);
    expect(screen.queryByText("2 each")).toBeNull();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByTestId("recipe-step-body-0").props.children).toBe(
      "Boil pasta",
    );
    fireEvent.press(screen.getByLabelText("Full recipe for Pasta"));
    settle(screen);
    expect(onOpen).toHaveBeenCalledWith(recipe);
  });

  it("marks an ingredient with no food as a kitchen basic", () => {
    const screen = renderSheet();
    expect(screen.getByText("Olive oil")).toBeTruthy();
    expect(screen.getAllByText("Kitchen basic")).toHaveLength(1);
  });

  it("closes and starts cooking the previewed recipe from its primary action", () => {
    const onOpen = jest.fn();
    const onClose = jest.fn();
    const onCook = jest.fn();
    const screen = renderSheet(onOpen, onClose, onCook);
    fireEvent.press(screen.getByLabelText("Cook Pasta"));
    settle(screen);
    expect(onClose).toHaveBeenCalled();
    expect(onCook).toHaveBeenCalledWith(recipe);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers to continue the active cook instead of starting it again", async () => {
    await startCooking(recipe);
    const onClose = jest.fn();
    const onCook = jest.fn();
    const screen = renderSheet(jest.fn(), onClose, onCook);

    expect(screen.queryByText("Cook this")).toBeNull();
    fireEvent.press(screen.getByLabelText("Continue cooking Pasta"));
    settle(screen);

    expect(onClose).toHaveBeenCalled();
    expect(onCook).toHaveBeenCalledWith(recipe);
  });

  it("still offers to cook another recipe while a different cook is active", async () => {
    await startCooking({ ...recipe, recipe_id: "r2", title: "Soup" });
    const onCook = jest.fn();
    const screen = renderSheet(jest.fn(), jest.fn(), onCook);

    expect(screen.getByText("Cook this")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Cook Pasta"));
    settle(screen);

    expect(onCook).toHaveBeenCalledWith(recipe);
  });

  it("closes without changing the payload", () => {
    const onOpen = jest.fn();
    const onClose = jest.fn();
    const screen = renderSheet(onOpen, onClose);
    fireEvent.press(screen.getByTestId("recipe-ingredients-close"));
    settle(screen);
    expect(onClose).toHaveBeenCalled();
  });

  it("updates the preview payload when the selected recipe changes", () => {
    const screen = renderSheet();
    const second = {
      ...recipe,
      recipe_id: "r2",
      title: "Rice",
      steps: ["Steam rice"],
    };
    screen.rerender(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, right: 0, bottom: 34, left: 0 },
        }}
      >
        <RecipeIngredientsSheet
          recipe={second}
          onClose={jest.fn()}
          onCook={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(screen.getByText("Rice")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByTestId("recipe-step-body-0").props.children).toBe(
      "Steam rice",
    );
  });

  it.each([
    ["up", -120, "opens the full recipe"],
    ["down", 500, "only closes"],
    ["a little", 40, "stays"],
  ])("a drag %s of the photo %s %s", async (_way, translationY, result) => {
    const onOpen = jest.fn();
    const onClose = jest.fn();
    const screen = renderSheet(onOpen, onClose);
    layOut(screen);
    // A finger that takes its time, so only the distance counts.
    let now = 0;
    const clock = jest.spyOn(performance, "now").mockImplementation(() => (now += 1000));
    fireGestureHandler(getByGestureTestId("recipe-preview-pan"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: translationY / 2 },
      { state: State.END, translationY },
    ]);
    clock.mockRestore();
    settle(screen);
    expect(onClose).toHaveBeenCalledTimes(result === "stays" ? 0 : 1);
    expect(onOpen).toHaveBeenCalledTimes(result === "opens the full recipe" ? 1 : 0);
  });

  it("keeps the first choice when the sheet is closed twice", () => {
    const onCook = jest.fn();
    const screen = renderSheet(jest.fn(), jest.fn(), onCook);
    layOut(screen);
    fireEvent.press(screen.getByLabelText("Cook Pasta"));
    fireEvent.press(screen.getByTestId("recipe-ingredients-close"));
    settle(screen);
    expect(onCook).toHaveBeenCalledWith(recipe);
  });
});
