import React from "react";
import { Dimensions } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RecipeDetail from "@/components/recipe-detail";
import type { RecipeSuggestion } from "@/types/recipes";

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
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

const recipe: RecipeSuggestion = {
  recipe_id: "10000000-0000-4000-8000-000000000001",
  title: "Spinach skillet",
  cook_time_minutes: 20,
  servings: 2,
  match_percent: 80,
  ingredients: [
    {
      name: "Spinach",
      inventory_item_id: "spinach",
      use_amount: 100,
      unit: "g",
    },
    { name: "Garlic", inventory_item_id: "garlic", use_amount: 0.25, unit: "head" },
    { name: "Salt", inventory_item_id: null, use_amount: 1, unit: "tsp" },
  ],
  steps: ["Prep the greens\nRinse the spinach.", "Sauté and serve."],
  saves_expiring: ["Spinach"],
};
const cookProps = {
  cooking: false,
  cookPending: false,
  onCook: jest.fn(),
  onDoneCooking: jest.fn(),
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity } },
});
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      {children}
    </SafeAreaProvider>
  </QueryClientProvider>
);

beforeEach(() => {
  client.clear();
  mockFetchRecipeImage.mockReset();
  mockFetchRecipeImage.mockReturnValue(new Promise(() => {}));
  mockFetchFoodImage.mockReset();
  mockFetchFoodImage.mockReturnValue(new Promise(() => {}));
});

it("shows the recipe photo in the hero", async () => {
  mockFetchRecipeImage.mockResolvedValue(readyPhoto);
  const screen = await render(
    <RecipeDetail
      recipe={recipe}
      isSaved={false}
      isSavePending={false}
      onToggleSave={jest.fn()}
      onClose={jest.fn()}
      {...cookProps}
    />,
    { wrapper },
  );
  expect(
    await screen.findByLabelText("Photo of Spinach skillet"),
  ).toBeTruthy();
  expect(mockFetchRecipeImage.mock.calls[0][0]).toBe(recipe.recipe_id);
});

it("renders the selected snapshot and sends its identity to the shared save action", async () => {
  const onToggleSave = jest.fn();
  const onClose = jest.fn();
  const screen = await render(
    <RecipeDetail
      recipe={recipe}
      isSaved={false}
      isSavePending={false}
      onToggleSave={onToggleSave}
      onClose={onClose}
      {...cookProps}
    />,
    { wrapper },
  );
  expect(screen.getByText("Spinach skillet")).toBeTruthy();
  expect(screen.getByText("100 g")).toBeTruthy();
  expect(screen.getByText("¼ head")).toBeTruthy();
  expect(screen.queryByText("In fridge")).toBeNull();
  expect(screen.queryByText("Buy")).toBeNull();
  expect(screen.getByText("Prep the greens")).toBeTruthy();
  expect(screen.getByText("Rinse the spinach.")).toBeTruthy();
  expect(screen.getByText("Sauté and serve.")).toBeTruthy();
  expect(screen.queryByTestId("recipe-step-heading-1")).toBeNull();
  expect(screen.getByTestId("recipe-step-body-1")).toHaveTextContent(
    "Sauté and serve.",
  );
  expect(screen.queryByText(recipe.recipe_id)).toBeNull();
  await fireEvent.press(
    screen.getByLabelText("Save Spinach skillet to household cookbook"),
  );
  expect(onToggleSave).toHaveBeenCalledWith(recipe, false);
  await fireEvent.press(screen.getByLabelText("Close recipe details"));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("marks an ingredient with no food as a kitchen basic", async () => {
  const screen = await render(
    <RecipeDetail
      recipe={recipe}
      isSaved={false}
      isSavePending={false}
      onToggleSave={jest.fn()}
      onClose={jest.fn()}
      {...cookProps}
    />,
    { wrapper },
  );
  expect(screen.getByTestId("recipe-detail-ingredient-2")).toHaveTextContent(
    "1 tsp Salt · kitchen basic",
  );
  expect(screen.getByTestId("recipe-detail-ingredient-1")).toHaveTextContent(
    "¼ head Garlic",
  );
  expect(screen.getByTestId("recipe-detail-ingredient-0")).toHaveTextContent(
    "100 g Spinach",
  );
});

it("shows Time, then Serves, each value above its label, and no Match", async () => {
  const screen = await render(
    <RecipeDetail
      recipe={recipe}
      isSaved={false}
      isSavePending={false}
      onToggleSave={jest.fn()}
      onClose={jest.fn()}
      {...cookProps}
    />,
    { wrapper },
  );
  const stats = screen.getByTestId("recipe-stats");
  expect(stats).toHaveTextContent("20 minTime2Serves");
  expect(screen.queryByText("Match")).toBeNull();
  expect(screen.getByLabelText("Time, 20 minutes")).toBeTruthy();
  expect(screen.getByLabelText("Serves 2")).toBeTruthy();
});

it("uses updated saved state and blocks a second toggle while saving", async () => {
  const onToggleSave = jest.fn();
  const props = {
    ...cookProps,
    recipe,
    onToggleSave,
    onClose: jest.fn(),
    isSaved: true,
  };
  const screen = await render(<RecipeDetail {...props} isSavePending />, { wrapper });
  await fireEvent.press(screen.getByLabelText("Remove Spinach skillet from saved recipes"));
  expect(onToggleSave).not.toHaveBeenCalled();
  await screen.rerender(<RecipeDetail {...props} isSavePending={false} />);
  await fireEvent.press(screen.getByLabelText("Remove Spinach skillet from saved recipes"));
  expect(onToggleSave).toHaveBeenCalledWith(recipe, true);
});

it("gives long ingredients the full row when text is enlarged", async () => {
  const original = Dimensions.get("window");
  const dimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
  Dimensions.set({ window: dimensions, screen: dimensions });
  const selected = {
    ...recipe,
    ingredients: [
      { ...recipe.ingredients[0], name: "Chickpeas, drained and rinsed" },
      recipe.ingredients[1],
    ],
  };
  const screen = await render(
    <RecipeDetail
      recipe={selected}
      isSaved={false}
      isSavePending={false}
      onToggleSave={jest.fn()}
      onClose={jest.fn()}
      {...cookProps}
    />,
    { wrapper },
  );
  expect(screen.getByTestId("recipe-detail-ingredient-column-0")).toBeTruthy();
  expect(screen.getByTestId("recipe-detail-ingredient-column-1")).toBeTruthy();
  await act(() =>
    Dimensions.set({
      window: { ...dimensions, fontScale: 2 },
      screen: dimensions,
    }),
  );
  expect(screen.queryByTestId("recipe-detail-ingredient-column-1")).toBeNull();
  expect(screen.getByTestId("recipe-detail-ingredient-0")).toBeTruthy();
  await screen.unmount();
  Dimensions.set({ window: original, screen: original });
});

it("pins Cook this until the recipe is the active cook, then Done cooking", async () => {
  const onCook = jest.fn();
  const onDoneCooking = jest.fn();
  const props = {
    recipe,
    isSaved: false,
    isSavePending: false,
    onToggleSave: jest.fn(),
    onClose: jest.fn(),
    cookPending: false,
    onCook,
    onDoneCooking,
  };
  const screen = await render(<RecipeDetail {...props} cooking={false} />, {
    wrapper,
  });
  await fireEvent.press(screen.getByText("Cook this"));
  expect(onCook).toHaveBeenCalledWith(recipe);
  expect(screen.queryByText("Done cooking")).toBeNull();

  await screen.rerender(<RecipeDetail {...props} cooking />);
  await fireEvent.press(screen.getByText("Done cooking"));
  expect(onDoneCooking).toHaveBeenCalledTimes(1);
  expect(onCook).toHaveBeenCalledTimes(1);

  await screen.rerender(<RecipeDetail {...props} cooking cookPending />);
  await fireEvent.press(screen.getByText("Done cooking"));
  expect(onDoneCooking).toHaveBeenCalledTimes(1);
});

it("shows each ingredient's photo, keeping a placeholder for one with no food", async () => {
  mockFetchFoodImage.mockImplementation(readyFoodPhoto);
  const screen = await render(
    <RecipeDetail
      recipe={recipe}
      isSaved={false}
      isSavePending={false}
      onToggleSave={jest.fn()}
      onClose={jest.fn()}
      {...cookProps}
    />,
    { wrapper },
  );
  expect(
    await screen.findAllByTestId("food-photo-image", { includeHiddenElements: true }),
  ).toHaveLength(2);
  expect(
    screen.getAllByTestId("food-photo-placeholder", { includeHiddenElements: true }),
  ).toHaveLength(1);
  expect(mockFetchFoodImage.mock.calls.map(([id]) => id).sort()).toEqual(["garlic", "spinach"]);
});
