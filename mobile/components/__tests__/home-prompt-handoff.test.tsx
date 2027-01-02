import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/image-api", () => ({
  fetchRecipeImage: () => new Promise(() => {}),
  fetchFoodImage: () => new Promise(() => {}),
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
jest.mock("@/components/first-visit", () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: object) => unknown) =>
    selector({ user: { id: "user-1", user_metadata: {} }, householdId: "household-1" }),
  firstNameFromMetadata: () => "Sam",
}));
jest.mock("@/stores/activeCook", () => ({
  useActiveCookStore: (selector: (s: unknown) => unknown) =>
    selector({ activeCook: null }),
}));
jest.mock("@/hooks/useActiveCook", () => ({
  useActiveCook: () => ({ start: jest.fn(), finish: jest.fn(), pending: false }),
  useIsActiveCook: () => false,
}));
jest.mock("@/hooks/useProfile", () => ({
  useProfile: () => ({ data: null, status: "success" }),
  firstNameFromProfile: () => null,
}));
jest.mock("@/hooks/useHomeLayout", () => ({
  useHomeLayout: () => ({ data: null, isLoading: false }),
}));
jest.mock("@/hooks/useSavedRecipes", () => ({
  useSavedRecipes: () => ({
    data: [],
    isPending: false,
    isError: false,
    savedIds: new Set<string>(),
    isToggling: false,
    toggle: jest.fn(),
    refetch: jest.fn(),
  }),
}));

type Inventory = ReturnType<typeof useInventoryItems>;
type Feed = ReturnType<typeof useRecipeFeed>;

const mockInventory = { current: {} as Partial<Inventory> };
jest.mock("@/hooks/useInventoryItems", () => ({
  useInventoryItems: () => mockInventory.current,
}));
const mockFeed = { current: {} as Partial<Feed> };
jest.mock("@/hooks/useRecipeFeed", () => ({
  useRecipeFeed: () => mockFeed.current,
}));

import HomeScreen from "@/app/(tabs)/index";
import RecipesScreen from "@/app/(tabs)/recipes";
import type {
  InventoryItem,
  useInventoryItems,
} from "@/hooks/useInventoryItems";
import type { useRecipeFeed } from "@/hooks/useRecipeFeed";
import { useRecipeRequestStore } from "@/stores/recipeRequest";

const stockedInventory: Partial<Inventory> = {
  data: [{ id: "lot-1", food_id: "food-1" } as InventoryItem],
  status: "success",
  isPending: false,
  isError: false,
  refetch: jest.fn(),
};

function idleFeed(overrides: Partial<Feed> = {}): Partial<Feed> {
  return {
    recipes: [],
    status: "idle",
    isRestoring: false,
    prefetchError: null,
    isBootstrapping: false,
    isPrefetching: false,
    isExhausted: false,
    ending: { kind: "empty", dish: "meal" },
    start: jest.fn(),
    retry: jest.fn(),
    retryPrefetch: jest.fn(),
    dismiss: jest.fn(),
    restore: jest.fn(),
    steer: jest.fn(),
    maybePrefetch: jest.fn(),
    ...overrides,
  };
}

function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } }),
  );
  return (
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
}

async function askOnHome(text: string) {
  await render(
    <Providers>
      <HomeScreen />
    </Providers>,
  );
  await fireEvent.changeText(screen.getByLabelText("What do you want to cook?"), text);
  await fireEvent.press(screen.getByLabelText("Generate recipes for this request"));
}

function openRecipes() {
  return render(
    <Providers>
      <RecipesScreen />
    </Providers>,
  );
}

beforeEach(() => {
  mockPush.mockClear();
  useRecipeRequestStore.getState().clear();
  mockInventory.current = stockedInventory;
  mockFeed.current = idleFeed();
});

it("starts a recipe feed with the request typed on Home", async () => {
  await askOnHome("  Something quick with chicken ");

  expect(mockPush).toHaveBeenCalledWith("/(tabs)/recipes");
  await openRecipes();

  expect(mockFeed.current.start).toHaveBeenCalledTimes(1);
  expect(mockFeed.current.start).toHaveBeenCalledWith({
    household_id: "household-1",
    preferences: { occasion: "Something quick with chicken" },
  });
});

it("clears Home's text box once the request is sent", async () => {
  await askOnHome("Low effort dinner");

  expect(screen.getByLabelText("What do you want to cook?").props.value).toBe("");
});

it("generates the request once, however often Recipes renders again", async () => {
  await askOnHome("Low effort dinner");
  const recipes = await openRecipes();
  const start = mockFeed.current.start;

  mockFeed.current = idleFeed({ start, status: "loading" });
  await recipes.rerender(
    <Providers>
      <RecipesScreen />
    </Providers>,
  );

  expect(start).toHaveBeenCalledTimes(1);
});

it("replaces a feed that is already showing with the Home request", async () => {
  mockFeed.current = idleFeed({ status: "ready" });
  await askOnHome("Use what's expiring");

  await openRecipes();

  expect(mockFeed.current.start).toHaveBeenCalledWith({
    household_id: "household-1",
    preferences: { occasion: "Use what's expiring" },
  });
});

it("waits for a stored feed to finish restoring before it generates", async () => {
  const start = jest.fn();
  mockFeed.current = idleFeed({ start, isRestoring: true });
  await askOnHome("Low effort dinner");
  const recipes = await openRecipes();
  expect(start).not.toHaveBeenCalled();

  mockFeed.current = idleFeed({ start });
  await recipes.rerender(
    <Providers>
      <RecipesScreen />
    </Providers>,
  );

  expect(start).toHaveBeenCalledTimes(1);
});

it("drops the request when the kitchen has nothing to cook with", async () => {
  mockInventory.current = { ...stockedInventory, data: [] };
  await askOnHome("Low effort dinner");

  await openRecipes();

  expect(mockFeed.current.start).not.toHaveBeenCalled();
  expect(useRecipeRequestStore.getState().pending).toBeNull();
});

it("drops the request when the kitchen fails to load", async () => {
  mockInventory.current = { status: "error", isPending: false, isError: true, refetch: jest.fn() };
  await askOnHome("Low effort dinner");
  const recipes = await openRecipes();

  mockInventory.current = stockedInventory;
  await recipes.rerender(
    <Providers>
      <RecipesScreen />
    </Providers>,
  );

  expect(mockFeed.current.start).not.toHaveBeenCalled();
  expect(useRecipeRequestStore.getState().pending).toBeNull();
});

it("sends nothing while the text box is blank", async () => {
  await render(
    <Providers>
      <HomeScreen />
    </Providers>,
  );

  await fireEvent.press(screen.getByLabelText("Generate recipes for this request"));

  expect(mockPush).not.toHaveBeenCalled();
});
