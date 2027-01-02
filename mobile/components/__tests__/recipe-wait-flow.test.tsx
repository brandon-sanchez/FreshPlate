import { Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, type Href } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { GestureHandlerRootView } from "react-native-gesture-handler";

const mockPlay = jest.fn();
jest.mock("expo-audio", () => ({
  createAudioPlayer: () => ({
    play: () => mockPlay(),
    seekTo: async () => {},
    remove: () => {},
  }),
  setAudioModeAsync: async () => {},
}));
jest.mock("expo-haptics", () => ({
  impactAsync: async () => {},
  selectionAsync: async () => {},
  ImpactFeedbackStyle: { Light: "light" },
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/image-api", () => ({
  fetchRecipeImage: () => new Promise(() => {}),
  fetchFoodImage: () => new Promise(() => {}),
}));
jest.mock("@/lib/recipe-photo-preload", () => ({
  preloadRecipePhotos: async () => {},
}));
jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@/components/glass-surface", () => "GlassSurface");
const mockReducedMotion = { current: true };
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion.current,
}));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ householdId: "h1", user: { id: "u1" } }),
}));
jest.mock("@/stores/activeCook", () => ({
  useActiveCookStore: (selector: (state: unknown) => unknown) =>
    selector({ activeCook: null }),
}));
jest.mock("@/hooks/useActiveCook", () => ({
  useActiveCook: () => ({ start: jest.fn(), pending: false }),
  useIsActiveCook: () => false,
}));
jest.mock("@/hooks/useSavedRecipes", () => ({
  useSavedRecipes: () => ({ data: [], savedIds: new Set() }),
}));
jest.mock("@/hooks/useInventoryItems", () => ({
  useInventoryItems: () => ({
    data: [
      {
        id: "1",
        food_id: "f",
        name: "Salmon",
        quantity: 1,
        unit: "g",
        expiration_date: null,
        storage_location: "fridge",
        created_at: "2027-01-01",
        category: null,
      },
    ],
    isPending: false,
    isError: false,
  }),
}));
type Request = { resolve: (page: unknown) => void; reject: (e: Error) => void };
const mockRequests: Request[] = [];
jest.mock("@/lib/recipe-feed-api", () => ({
  RECIPE_FEED_REQUEST_TIMEOUT_MS: 56000,
  fetchLatestRecipeFeed: async () => ({ data: null }),
  createRecipeFeedSession: () =>
    new Promise((resolve, reject) => mockRequests.push({ resolve, reject })),
}));

import TabLayout from "@/app/(tabs)/_layout";
import RecipesScreen from "@/app/(tabs)/recipes";
import { useRecipeRequestStore } from "@/stores/recipeRequest";
import { useRecipeWaitStore } from "@/stores/recipeWait";

const LONGER_THAN_ANY_ENDING_MS = 9000;
const page = (title: string) => ({
  data: {
    session_id: title,
    recipes: [
      {
        recipe_id: title,
        title,
        cook_time_minutes: 5,
        servings: 1,
        ingredients: [{ name: "Salmon", use_amount: 1, unit: "g" }],
        steps: ["Cook it"],
        match_percent: 90,
        saves_expiring: [],
      },
    ],
    has_more: false,
    next_cursor: null,
    ready_count: 1,
  },
});

const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(path: string) {
  await act(async () => router.navigate(path as Href));
  await pass(700);
}
async function askFromHome(request: string) {
  await act(async () => {
    useRecipeRequestStore.getState().submit(request);
    router.push("/(tabs)/recipes");
  });
  await pass(700);
}
async function answer(respond: (request: Request) => void) {
  await act(async () => respond(mockRequests.at(-1)!));
  await pass(LONGER_THAN_ANY_ENDING_MS);
}
const succeed = (title: string) =>
  answer(({ resolve }) => resolve(page(title)));
const fail = () => answer(({ reject }) => reject(new Error("offline")));
const chefCovers = () => screen.queryByTestId("recipe-wait") !== null;
const readyLabel = () => screen.queryByTestId("recipes-ready");

async function renderApp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const tab = (name: string) =>
    function Tab() {
      return <Text>{name}</Text>;
    };
  await renderRouter(
    {
      _layout: () => (
        <GestureHandlerRootView>
          <QueryClientProvider client={client}>
            <Stack screenOptions={{ headerShown: false }} />
          </QueryClientProvider>
        </GestureHandlerRootView>
      ),
      "(tabs)/_layout": TabLayout,
      "(tabs)/index": tab("Home"),
      "(tabs)/inventory": tab("Inventory"),
      "(tabs)/add-item": tab("Add"),
      "(tabs)/recipes": RecipesScreen,
      "(tabs)/profile": tab("Profile"),
      cook: tab("Cook"),
    },
    { initialUrl: "/recipes" },
  );
  await pass(50);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockRequests.length = 0;
  mockPlay.mockClear();
  useRecipeWaitStore.setState({ wait: null });
});
afterEach(() => jest.useRealTimers());

describe.each([true, false])("recipe wait with Reduce Motion %s", (reduced) => {
  beforeEach(async () => {
    mockReducedMotion.current = reduced;
    await renderApp();
    await askFromHome("dinner");
  });

  it("hands over to the recipes", async () => {
    expect(chefCovers()).toBe(true);
    await succeed("Lemon salmon");
    expect(chefCovers()).toBe(false);
    expect(useRecipeWaitStore.getState().wait).toBeNull();
    expect(mockPlay).toHaveBeenCalledTimes(1);
  });

  it("shows the recipes of a request sent after a failure", async () => {
    await fail();
    await open("/");
    await askFromHome("use up salmon");
    await succeed("Salmon soup");
    expect(chefCovers()).toBe(false);
    await open("/");
    expect(screen.queryByLabelText(/Recipes didn’t load/)).toBeNull();
    expect(readyLabel()).toBeNull();
  });

  it("shows the recipes of a request sent while the last ones wait", async () => {
    await open("/");
    await succeed("Lemon salmon");
    expect(readyLabel()).not.toBeNull();
    await askFromHome("lunch");
    expect(chefCovers()).toBe(true);
    expect(screen.queryByLabelText(/Go back to the chef/)).toBeNull();
    await succeed("Salmon soup");
    expect(chefCovers()).toBe(false);
  });

  it("reads the newest note when a request is replaced", async () => {
    await open("/");
    await askFromHome("something with salmon");
    const { steps } = useRecipeWaitStore.getState().wait!;
    expect(steps.map(({ text }) => text).join()).toMatch(/salmon/);
    await succeed("Salmon soup");
    expect(chefCovers()).toBe(false);
  });

  it("doesn't announce recipes that were seen after cooking", async () => {
    await act(async () => router.push("/cook" as Href));
    await pass(700);
    await succeed("Lemon salmon");
    await act(async () => router.back());
    await pass(700);
    expect(chefCovers()).toBe(false);
    await open("/");
    expect(readyLabel()).toBeNull();
    expect(mockPlay).toHaveBeenCalledTimes(1);
  });
});
