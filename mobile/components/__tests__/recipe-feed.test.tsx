import React from "react";
import * as ReactNative from "react-native";
import {
  act,
  cleanup,
  fireEvent,
  render as renderNative,
  within,
} from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { State, type GestureType } from "react-native-gesture-handler";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RecipeSuggestion } from "@/types/recipes";
import type { RecipeFeedEnding } from "@/lib/recipes";

const mockFetchRecipeImage = jest.fn();
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/image-api", () => ({
  fetchRecipeImage: (...args: unknown[]) => mockFetchRecipeImage(...args),
  fetchFoodImage: () => new Promise(() => {}),
}));

const mockReducedMotion = jest.fn(() => false);
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion(),
}));

jest.mock("@expo/vector-icons/Feather", () => {
  const MockIcon = () => null;
  return MockIcon;
});

jest.mock("@expo/vector-icons/FontAwesome", () => {
  const MockIcon = () => null;
  return MockIcon;
});

jest.mock("@expo/vector-icons/Ionicons", () => {
  const MockIcon = () => null;
  return MockIcon;
});

import RecipeFeed, { newFeedView, type RecipeFeedView } from "@/components/recipe-feed";
import { motionDuration, motionStagger } from "@/constants/motion";

function render(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const screen = renderNative(ui, {
    wrapper: ({ children }) => (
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
    ),
  });
  layOut(screen);
  return screen;
}

const baseRecipe: RecipeSuggestion = {
  recipe_id: "recipe-1",
  title: "Spinach Pasta",
  cook_time_minutes: 24,
  servings: 2,
  ingredients: [
    {
      name: "Spinach",
      inventory_item_id: "spinach",
      use_amount: 100,
      unit: "g",
    },
    { name: "Pasta", inventory_item_id: "pasta", use_amount: 200, unit: "g" },
  ],
  steps: ["Cook it"],
  match_percent: 92,
  saves_expiring: ["Baby Spinach"],
};

function withFoods(recipeId: string, foods: string[]): RecipeSuggestion {
  return {
    ...baseRecipe,
    recipe_id: recipeId,
    title: recipeId,
    ingredients: foods.map((food) => ({
      name: food,
      inventory_item_id: food,
      use_amount: 1,
      unit: "each",
    })),
  };
}

const sweepFeed = [
  withFoods("alike-above", ["salmon", "rice", "lemon"]),
  withFoods("chosen", ["salmon", "rice", "lemon", "peas"]),
  withFoods("unalike", ["chickpeas", "tomatoes", "carrots"]),
  withFoods("alike", ["salmon", "rice", "lemon", "garlic"]),
  withFoods("unalike-too", ["eggs", "spaghetti", "parmesan"]),
];

function expectRenderedLeaving(
  screen: ReturnType<typeof render>,
  ids: string[],
) {
  const leaving = screen
    .queryAllByTestId("recipe-sweep-leaving", { includeHiddenElements: true })
    .map((wrapper) =>
      within(wrapper)
        .getAllByTestId(/^recipe-card-open-/, { includeHiddenElements: true })
        .map((card) =>
          String(card.props.testID).replace("recipe-card-open-", ""),
        ),
    )
    .flat();
  expect(leaving).toEqual(ids);
}

const SWEEP_OF_TWO_MS = motionStagger.sweep + motionDuration.fast;

const defaultProps = {
  preferences: {},
  isPrefetching: false,
  prefetchError: null,
  isExhausted: false,
  header: null,
  tabBarHeight: 80,
  margin: 24,
  onDismiss: jest.fn(),
  onSteer: jest.fn(),
  onUnsteer: jest.fn(),
  onNearEnd: jest.fn(),
  onRetryMore: jest.fn(),
  onAddItems: jest.fn(),
  onEditAnswers: jest.fn(),
  ending: { kind: "empty", dish: "meal" } as RecipeFeedEnding,
  onCook: jest.fn(),
  onRestore: jest.fn(),
  onPreview: jest.fn(),
};

const memoryAt = (view: Partial<RecipeFeedView>) => ({
  current: { ...newFeedView(), ...view },
});

function layOut(screen: ReturnType<typeof renderNative>, height = 460) {
  fireEvent(screen.getByTestId("recipe-feed-viewport"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
  });
}

describe("RecipeFeed", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    ReactNative.Dimensions.set({
      window: { width: 390, height: 844, scale: 3, fontScale: 1 },
      screen: { width: 390, height: 844, scale: 3, fontScale: 1 },
    });
    mockReducedMotion.mockReturnValue(false);
    defaultProps.onPreview.mockClear();
    mockFetchRecipeImage.mockReset();
    mockFetchRecipeImage.mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    cleanup();
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function flushRunOnJS() {
    act(() => jest.advanceTimersByTime(0));
  }

  function swipe(
    translationX: number,
    velocityX = 0,
    endState: State = State.END,
    recipeId = "recipe-1",
  ) {
    // `fireGestureHandler` sends every event at once, and the card works out the
    // finger's speed from when they arrive.
    const { handlers } = getByGestureTestId(`recipe-card-swipe-${recipeId}`) as GestureType;
    const send = (x: number) => ({ translationX: x }) as never;
    const update = (x: number) => handlers.onUpdate?.(send(x));
    const done = endState === State.END;
    act(() => {
      handlers.onBegin?.(send(0));
      handlers.onStart?.(send(0));
      jest.advanceTimersByTime(100);
      for (const moves of [2, 1]) {
        update(translationX - moves * velocityX * 0.016);
        jest.advanceTimersByTime(16);
      }
      update(translationX);
      handlers.onEnd?.(send(translationX), done);
      handlers.onFinalize?.(send(translationX), done);
    });
    flushRunOnJS();
  }

  function renderFeed(props: Partial<React.ComponentProps<typeof RecipeFeed>>) {
    return render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} recipes={[baseRecipe]} {...props} />,
    );
  }

  it("starts cooking on a full right swipe and ignores a short one", () => {
    const onCook = jest.fn();
    render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} recipes={[baseRecipe]} onCook={onCook} />,
    );
    swipe(60);
    expect(onCook).not.toHaveBeenCalled();
    swipe(140);
    expect(onCook).toHaveBeenCalledWith(baseRecipe);
  });

  it("starts cooking on a quick flick right", () => {
    const onCook = jest.fn();
    render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} recipes={[baseRecipe]} onCook={onCook} />,
    );
    swipe(48, 1200);
    expect(onCook).toHaveBeenCalledWith(baseRecipe);
  });

  it("discards a card on a full left swipe once it slides off, with an Undo", () => {
    const onDismiss = jest.fn();
    const onRestore = jest.fn();
    const screen = renderFeed({ onDismiss, onRestore });
    swipe(-140);
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(motionDuration.throw));
    expect(onDismiss).toHaveBeenCalledWith(["recipe-1"]);
    expect(screen.getByText("Recipe removed")).toBeTruthy();
    fireEvent.press(screen.getByTestId("recipe-undo-latest"));
    expect(onRestore).toHaveBeenCalledWith(["recipe-1"]);
  });

  it("brings back one of several removals after the message has gone", () => {
    const onRestore = jest.fn();
    const memory = memoryAt({});
    const [first, second, third] = ["one", "two", "three"].map((id) => ({
      ...baseRecipe,
      recipe_id: id,
      title: `Recipe ${id}`,
    }));
    const feed = (recipes: RecipeSuggestion[]) => (
      <RecipeFeed {...defaultProps} memory={memory} recipes={recipes} onRestore={onRestore} />
    );
    const screen = render(feed([first, second, third]));
    for (const [id, rest] of [
      ["one", [second, third]],
      ["two", [third]],
    ] as const) {
      swipe(-140, 0, State.END, id);
      act(() => jest.advanceTimersByTime(motionDuration.throw));
      screen.rerender(feed([...rest]));
    }
    act(() => jest.advanceTimersByTime(6000));
    expect(screen.queryByTestId("recipe-undo-latest")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "2 removed. Bring recipes back" }));
    fireEvent.press(screen.getByRole("button", { name: "Undo: Recipe one" }));

    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(onRestore).toHaveBeenCalledWith(["one"]);
    expect(
      screen.getByRole("button", { name: "1 removed. Bring recipes back" }),
    ).toBeTruthy();
  });

  it("still offers recipes removed before the app restarted", () => {
    const onRestore = jest.fn();
    const screen = renderFeed({
      dismissedRecipes: [{ ...baseRecipe, recipe_id: "old", title: "Old soup" }],
      onRestore,
    });
    fireEvent.press(screen.getByTestId("recipe-undo-open"));
    fireEvent.press(screen.getByRole("button", { name: "Undo: Old soup" }));
    expect(onRestore).toHaveBeenCalledWith(["old"]);
    expect(screen.queryByTestId("recipe-undo-open")).toBeNull();
  });

  it("springs a short left swipe back without discarding", () => {
    const onDismiss = jest.fn();
    const onSteer = jest.fn();
    renderFeed({ onDismiss, onSteer });
    swipe(-60);
    act(() => jest.advanceTimersByTime(motionDuration.throw));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onSteer).not.toHaveBeenCalled();
  });

  it("ignores a swipe that the feed's scroll cancels", () => {
    const onCook = jest.fn();
    const onDismiss = jest.fn();
    renderFeed({ onCook, onDismiss });
    swipe(-140, 0, State.CANCELLED);
    swipe(140, 0, State.CANCELLED);
    act(() => jest.advanceTimersByTime(motionDuration.throw));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onCook).not.toHaveBeenCalled();
  });

  it("finishes a discard when the card is grabbed again as it leaves", () => {
    const onCook = jest.fn();
    const onDismiss = jest.fn();
    renderFeed({ onCook, onDismiss });
    swipe(-140);
    swipe(140);
    act(() => jest.advanceTimersByTime(motionDuration.throw));
    expect(onCook).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledWith(["recipe-1"]);
  });

  it("springs back when the release flicks against a long swipe", () => {
    const onCook = jest.fn();
    const onDismiss = jest.fn();
    renderFeed({ onCook, onDismiss });
    swipe(-110, 1200);
    swipe(110, -1200);
    act(() => jest.advanceTimersByTime(motionDuration.throw));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onCook).not.toHaveBeenCalled();
  });

  it("discards on a quick flick left", () => {
    const onDismiss = jest.fn();
    renderFeed({ onDismiss });
    swipe(-48, -1200);
    act(() => jest.advanceTimersByTime(motionDuration.throw));
    expect(onDismiss).toHaveBeenCalledWith(["recipe-1"]);
  });

  it("discards with a short fade when Reduce Motion is on", () => {
    mockReducedMotion.mockReturnValue(true);
    const onDismiss = jest.fn();
    renderFeed({ onDismiss });
    swipe(-140);
    act(() => jest.advanceTimersByTime(motionDuration.instant));
    expect(onDismiss).toHaveBeenCalledWith(["recipe-1"]);
  });

  it("offers cook and discard as screen reader actions on the card", () => {
    const onCook = jest.fn();
    const onDismiss = jest.fn();
    const screen = renderFeed({ onCook, onDismiss });
    const summary = screen.getByTestId("recipe-card-preview-recipe-1");
    // VoiceOver on the New Architecture reads an action's name, not its label.
    expect(
      summary.props.accessibilityActions.map(
        (action: { name: string }) => action.name,
      ),
    ).toEqual(expect.arrayContaining(["Cook this", "Not this"]));
    fireEvent(summary, "accessibilityAction", {
      nativeEvent: { actionName: "Cook this" },
    });
    expect(onCook).toHaveBeenCalledWith(baseRecipe);
    fireEvent(summary, "accessibilityAction", {
      nativeEvent: { actionName: "Not this" },
    });
    expect(onDismiss).toHaveBeenCalledWith(["recipe-1"]);
    expect(screen.getByText("Recipe removed")).toBeTruthy();
  });

  it("sweeps with a short plain fade when Reduce Motion is on", () => {
    mockReducedMotion.mockReturnValue(true);
    const onDismiss = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "chosen" })}
        onDismiss={onDismiss}
        recipes={sweepFeed}
      />,
    );

    fireEvent.press(screen.getByTestId("recipe-more-like-this"));
    expectRenderedLeaving(screen, ["unalike", "unalike-too"]);
    const [wrapper] = screen.getAllByTestId("recipe-sweep-leaving", {
      includeHiddenElements: true,
    });
    expect(wrapper).toHaveStyle({ transform: [] });
    act(() => jest.advanceTimersByTime(79));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));

    expect(onDismiss).toHaveBeenCalledWith(["unalike", "unalike-too"]);
  });

  it("says what More like this took out, and Undo brings it back", () => {
    const onDismiss = jest.fn();
    const onRestore = jest.fn();
    const onUnsteer = jest.fn();
    const screen = renderFeed({
      memory: memoryAt({ activeId: "chosen" }),
      onDismiss,
      onRestore,
      onUnsteer,
      recipes: sweepFeed,
    });
    fireEvent.press(screen.getByTestId("recipe-more-like-this"));
    act(() => jest.advanceTimersByTime(1000));
    expect(onDismiss).toHaveBeenCalledWith(["unalike", "unalike-too"]);
    expect(screen.getByText("2 recipes removed")).toBeTruthy();
    expect(screen.getByTestId("recipe-more-like-this")).toBeSelected();
    fireEvent.press(screen.getByTestId("recipe-undo-latest"));
    expect(onRestore).toHaveBeenCalledWith(["unalike", "unalike-too"]);
    expect(onUnsteer).toHaveBeenCalledWith(expect.objectContaining({ recipe_id: "chosen" }));
    expect(screen.getByTestId("recipe-more-like-this")).not.toBeSelected();
  });

  it("sweeps unalike cards below for More like this and keeps alike ones", () => {
    const onDismiss = jest.fn();
    const onSteer = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "chosen" })}
        onDismiss={onDismiss}
        onSteer={onSteer}
        recipes={sweepFeed}
      />,
    );

    fireEvent.press(screen.getByTestId("recipe-more-like-this"));

    expect(onSteer).toHaveBeenCalledWith("more", sweepFeed[1]);
    expectRenderedLeaving(screen, ["unalike", "unalike-too"]);
    act(() => jest.advanceTimersByTime(SWEEP_OF_TWO_MS - 1));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith(["unalike", "unalike-too"]);
  });

  it("sweeps the card and alike cards below for Less like this", () => {
    const onDismiss = jest.fn();
    const onSteer = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "chosen" })}
        onDismiss={onDismiss}
        onSteer={onSteer}
        recipes={sweepFeed}
      />,
    );

    fireEvent.press(screen.getByTestId("recipe-less-like-this"));
    expectRenderedLeaving(screen, ["chosen", "alike"]);
    act(() => jest.advanceTimersByTime(SWEEP_OF_TWO_MS));

    expect(onSteer).toHaveBeenCalledWith("less", sweepFeed[1]);
    expect(onDismiss).toHaveBeenCalledWith(["chosen", "alike"]);
  });

  it("commits a running sweep when the feed unmounts", () => {
    const onDismiss = jest.fn();
    const { getByTestId, unmount } = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "chosen" })}
        onDismiss={onDismiss}
        recipes={sweepFeed}
      />,
    );

    fireEvent.press(getByTestId("recipe-less-like-this"));
    unmount();

    expect(onDismiss).toHaveBeenCalledWith(["chosen", "alike"]);
  });
  it("shows an honest loading tail while existing recipes stay scrollable", () => {
    const { getByTestId, getByText, queryByText } = render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} isPrefetching recipes={[baseRecipe]} />,
    );
    expect(getByTestId("recipe-feed-loading", { includeHiddenElements: true })).toBeTruthy();
    expect(getByText("Spinach Pasta")).toBeTruthy();
    expect(queryByText("That's all for now")).toBeNull();
  });
  it("claims touches around the card's buttons so a disabled tap never opens the preview", () => {
    const screen = render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} recipes={[baseRecipe]} isSavePending />,
    );
    const nearestResponder = (testID: string) => {
      let node = screen.getByTestId(testID).parent;
      while (
        node &&
        (node.props.testID === testID || !node.props.onStartShouldSetResponder)
      ) {
        node = node.parent;
      }
      return node;
    };
    for (const testID of [
      "recipe-card-save-recipe-1",
      "recipe-card-cook-recipe-1",
    ]) {
      const claimer = nearestResponder(testID);
      expect(claimer?.props.testID).not.toBe("recipe-card-open-recipe-1");
      expect(claimer?.props.onStartShouldSetResponder()).toBe(true);
    }
  });

  it("sends More like this to its handler without opening or removing the card", () => {
    mockReducedMotion.mockReturnValue(true);
    const onSteer = jest.fn();
    const onDismiss = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        onSteer={onSteer}
        onDismiss={onDismiss}
        recipes={[baseRecipe]}
      />,
    );
    fireEvent.press(screen.getByTestId("recipe-more-like-this"));
    act(() => jest.runOnlyPendingTimers());
    expect(onSteer).toHaveBeenCalledWith("more", baseRecipe);
    expect(onDismiss).not.toHaveBeenCalled();
    expect(defaultProps.onPreview).not.toHaveBeenCalled();
  });

  it("requests photos only for the active card and its neighbor", async () => {
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        recipes={Array.from({ length: 5 }, (_, index) => ({
          ...baseRecipe,
          recipe_id: `recipe-${index + 1}`,
        }))}
      />,
    );
    fireEvent(screen.getByTestId("recipe-feed-viewport"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 650 } },
    });
    await act(async () => {});
    expect(mockFetchRecipeImage.mock.calls.map(([id]) => id).sort()).toEqual([
      "recipe-1",
      "recipe-2",
    ]);
  });

  it("offers a new request and more foods at honest exhaustion", () => {
    const onAddItems = jest.fn();
    const onEditAnswers = jest.fn();
    const { getByTestId } = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        onAddItems={onAddItems}
        onEditAnswers={onEditAnswers}
        isExhausted
        recipes={[]}
      />,
    );

    fireEvent.press(getByTestId("recipe-feed-add-items"));
    fireEvent.press(getByTestId("recipe-feed-edit-answers"));

    expect(onAddItems).toHaveBeenCalledTimes(1);
    expect(onEditAnswers).toHaveBeenCalledTimes(1);
  });

  it("says the kitchen can't make a full meal and suggests what to add", () => {
    const { getByText } = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        preferences={{ diet: "Vegan" }}
        isExhausted
        recipes={[]}
      />,
    );

    expect(getByText("Not enough for a full meal")).toBeTruthy();
    expect(
      getByText(
        "Add a main to build a meal around, such as beans, tofu, lentils or pasta, or change your request.",
      ),
    ).toBeTruthy();
  });

  it("names the dish an empty snack or dessert feed couldn't make", () => {
    const { getByText } = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        ending={{ kind: "empty", dish: "dessert" }}
        isExhausted
        recipes={[]}
      />,
    );

    expect(getByText("Not enough for a dessert")).toBeTruthy();
  });

  it("says the cook has seen them all after dismissing every card", () => {
    const { getByText, getByTestId } = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        ending={{ kind: "dismissed" }}
        isExhausted
        recipes={[]}
      />,
    );

    expect(getByText("You've seen them all")).toBeTruthy();
    expect(getByTestId("recipe-feed-add-items")).toBeTruthy();
    expect(getByTestId("recipe-feed-edit-answers")).toBeTruthy();
  });


  it("keeps the cards below when no steered batch can load", () => {
    const onDismiss = jest.fn();
    const onSteer = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "chosen" })}
        isExhausted
        onDismiss={onDismiss}
        onSteer={onSteer}
        recipes={sweepFeed}
      />,
    );
    fireEvent.press(screen.getByTestId("recipe-more-like-this"));
    act(() => jest.advanceTimersByTime(SWEEP_OF_TWO_MS));
    expect(onSteer).toHaveBeenCalledWith("more", sweepFeed[1]);
    expectRenderedLeaving(screen, []);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("opens the preview from the card but not from its save button", () => {
    const onToggleSave = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({})}
        recipes={[baseRecipe]}
        onToggleSave={onToggleSave}
      />,
    );
    fireEvent.press(screen.getByTestId("recipe-card-save-recipe-1"));
    expect(onToggleSave).toHaveBeenCalledWith(baseRecipe, false);
    expect(defaultProps.onPreview).not.toHaveBeenCalled();
    fireEvent.press(
      screen.getByTestId("recipe-card-open-recipe-1", { includeHiddenElements: true }),
    );
    expect(defaultProps.onPreview).toHaveBeenCalledWith(baseRecipe);
  });

  it("reads the card out as one button with its place in the stack", () => {
    const screen = render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} recipes={[baseRecipe]} />,
    );
    const summary = screen.getByTestId("recipe-card-preview-recipe-1");
    expect(summary).toHaveProp("accessibilityRole", "button");
    expect(summary).toHaveProp(
      "accessibilityLabel",
      "Recipe 1 of 1. Spinach Pasta. 24 minutes, serves 2. Uses up Baby Spinach",
    );
    fireEvent(summary, "accessibilityTap");
    expect(defaultProps.onPreview).toHaveBeenCalledWith(baseRecipe);
  });

  it.each([
    ["open on a tall screen", 460, "Hide recipe photos"],
    ["closed on a short one", 290, "Show recipe photos"],
  ])("starts with the bar %s", (_where, height, label) => {
    const screen = render(
      <RecipeFeed {...defaultProps} memory={memoryAt({})} recipes={[baseRecipe]} />,
    );
    layOut(screen, height);
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  });

  it("comes back to the same card with the bar as it was left", () => {
    mockReducedMotion.mockReturnValue(true);
    const memory = memoryAt({});
    const feed = (visit: string) => (
      <RecipeFeed key={visit} {...defaultProps} memory={memory} recipes={sweepFeed} />
    );
    const screen = render(feed("first"));
    fireEvent.press(screen.getByTestId("recipe-bar-photo-unalike"));
    fireEvent.press(screen.getByTestId("recipe-bar-toggle"));
    screen.rerender(feed("second"));
    layOut(screen);
    expect(screen.getByRole("button", { name: "Show recipe photos" })).toBeTruthy();
    expect(screen.getByTestId("recipe-card-preview-unalike")).toBeTruthy();
    expect(screen.queryByTestId("recipe-card-preview-alike-above")).toBeNull();
  });

  it("counts only the front card as seen when asking for more", () => {
    const onNearEnd = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "chosen" })}
        onNearEnd={onNearEnd}
        recipes={sweepFeed}
      />,
    );
    layOut(screen);
    expect(onNearEnd).toHaveBeenLastCalledWith(1);
  });

  it("shows a failed batch as the last card, read out as an alert", () => {
    const onRetryMore = jest.fn();
    const screen = render(
      <RecipeFeed
        {...defaultProps}
        memory={memoryAt({ activeId: "recipe-feed-tail" })}
        onRetryMore={onRetryMore}
        recipes={[baseRecipe]}
        prefetchError={new Error("AI unavailable")}
      />,
    );
    expect(screen.getByRole("alert")).toHaveProp(
      "accessibilityLabel",
      "More recipes didn't load. Check your connection and try again.",
    );
    fireEvent.press(screen.getByTestId("recipe-feed-more-retry"));
    expect(onRetryMore).toHaveBeenCalled();
  });
});
