import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import RecipeCard, { RecipeSkeletonCard } from "@/components/recipe-card";
import RecipeNotice, { type NoticeAction } from "@/components/recipe-notice";
import RecipeStack, {
  type RecipeStackHandle,
  type RecipeStackItem,
} from "@/components/recipe-stack";
import RecipeSteerBar, {
  STEER_BAR_CLOSED,
  STEER_BAR_GAP,
  STEER_BAR_REVEAL,
  type SteerBarTail,
} from "@/components/recipe-steer-bar";
import { radius } from "@/constants/theme";
import RecipeUndo, { type RemovedRecipes } from "@/components/recipe-undo";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useRecipeSweep } from "@/hooks/useRecipeSweep";
import { useTheme } from "@/hooks/useTheme";
import { toastStack } from "@/lib/toast";
import { stackSpacing } from "@/lib/recipe-stack-layout";
import type { SteerDirection, SteerSignal } from "@/lib/recipe-steering";
import { recipeFeedEndingCopy, type RecipeFeedEnding } from "@/lib/recipes";
import type { RecipePreferences, RecipeSuggestion } from "@/types/recipes";

const TAIL_ID = "recipe-feed-tail";
const NO_IDS: ReadonlySet<string> = new Set();
const NO_RECIPES: RecipeSuggestion[] = [];
/** Under this stage height, in points, the bar starts closed and the cards say less, so the photo keeps its size. */
const ROOMY_STAGE = 440;
/** Under this card height at the default text size, in points, a card keeps only the essentials. */
const TIGHT_CARD = 170;
/** On a very tall screen the cards stop growing here, in points. */
const MAX_CARD_HEIGHT = 640;

/** What the cook left on screen, so the feed can come back the same way. */
export type RecipeFeedView = {
  /** The card at the front, or `null` for the first one. */
  activeId: string | null;
  /** Whether the bar shows its photos, or `null` until the cook has chosen. */
  barOpen: boolean | null;
  /** Recipes the cook asked for more of. */
  likedIds: ReadonlySet<string>;
  /** Whether the recipes were just made, so their cards still have to arrive. */
  arriving: boolean;
  /** What the cook took out, newest first, or `null` until the feed has shown. */
  removed: readonly RemovedRecipes[] | null;
};

/**
 * Returns the view a set of recipes starts with: the first card, and the bar
 * as the cook last left it.
 */
export function newFeedView({
  barOpen = null,
  arriving = false,
}: Partial<Pick<RecipeFeedView, "barOpen" | "arriving">> = {}): RecipeFeedView {
  return { activeId: null, barOpen, likedIds: NO_IDS, arriving, removed: null };
}

type RecipeFeedProps = {
  recipes: RecipeSuggestion[];
  /** Cards already taken out of this set, such as before the app restarted. */
  dismissedRecipes?: RecipeSuggestion[];
  preferences: RecipePreferences;
  isPrefetching: boolean;
  prefetchError: Error | null;
  isExhausted: boolean;
  /** Why the feed ended, which picks the copy shown once it is exhausted. */
  ending: RecipeFeedEnding;
  /** Height the tab bar covers at the bottom of the screen, in points. */
  tabBarHeight: number;
  /** Space left and right, in points. */
  margin: number;
  /** What sits above the cards, such as the request line. */
  header: ReactNode;
  /**
   * Where the feed keeps what the cook left on screen. It is read when the
   * feed mounts and written as the cook moves, without rendering the screen.
   */
  memory: RefObject<RecipeFeedView>;
  /**
   * Removes cards from the feed: the cards a sweep took out once their exits
   * finish, or a discarded card once it has left the screen.
   */
  onDismiss: (recipeIds: readonly string[]) => void;
  /** Puts dismissed cards back in their places; called by Undo. */
  onRestore: (recipeIds: readonly string[]) => void;
  /**
   * Called by "More like this" or "Less like this" with the front card's
   * recipe, before the sweep's cards leave.
   */
  onSteer: (direction: SteerDirection, recipe: RecipeSuggestion) => void;
  /** Takes back the pick for a recipe, when its sweep is undone. */
  onUnsteer: (recipe: RecipeSuggestion) => void;
  onNearEnd: (lastVisibleIndex: number) => void;
  onRetryMore: () => void;
  onAddItems: () => void;
  onEditAnswers: () => void;
  savedIds?: ReadonlySet<string>;
  onToggleSave?: (recipe: RecipeSuggestion, saved: boolean) => void;
  isSavePending?: boolean;
  /** Opens a recipe's preview from its card. */
  onPreview: (recipe: RecipeSuggestion) => void;
  /** Starts a cook of the recipe from its card. */
  onCook: (recipe: RecipeSuggestion) => void;
};

/**
 * The stack of generated recipes and the bar that steers it. A swipe up or
 * down moves through the cards, a right swipe starts a cook through `onCook`,
 * and a left swipe discards the card through `onDismiss`. {@link RecipeUndo}
 * keeps everything that left and brings it back through `onRestore`.
 */
export default function RecipeFeed({
  recipes,
  dismissedRecipes = NO_RECIPES,
  preferences,
  isPrefetching,
  prefetchError,
  isExhausted,
  ending,
  tabBarHeight,
  margin,
  header,
  memory,
  onDismiss,
  onRestore,
  onSteer,
  onUnsteer,
  onNearEnd,
  onRetryMore,
  onAddItems,
  onEditAnswers,
  savedIds = NO_IDS,
  onToggleSave = () => undefined,
  isSavePending = false,
  onPreview,
  onCook,
}: RecipeFeedProps) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [stageHeight, setStageHeight] = useState(0);
  const roomy = stageHeight >= ROOMY_STAGE;
  const { insets, edges } = stackSpacing(roomy);
  const fullCardHeight = Math.min(MAX_CARD_HEIGHT, stageHeight - insets.top - insets.bottom);
  const hasBar = recipes.length > 0;

  const tail: SteerBarTail | null = isPrefetching
    ? "loading"
    : prefetchError
      ? "error"
      : isExhausted
        ? "end"
        : null;
  const [initial] = useState(() => {
    const { activeId, barOpen, likedIds, arriving } = memory.current;
    const index =
      activeId === TAIL_ID
        ? recipes.length
        : Math.max(0, recipes.findIndex((recipe) => recipe.recipe_id === activeId));
    return { index, barOpen, likedIds, arriving };
  });
  // A sweep still running when the feed unmounts reports to the view it
  // started in, even when a new request has replaced it.
  const [view] = useState(() => memory.current);
  const [removed, setRemoved] = useState<readonly RemovedRecipes[]>(
    () =>
      view.removed ??
      dismissedRecipes.map((recipe) => ({
        id: `earlier-${recipe.recipe_id}`,
        cause: "earlier",
        recipe,
        ids: [recipe.recipe_id],
      })),
  );
  const [returningId, setReturningId] = useState<string | null>(null);
  const clearReturning = useCallback(() => setReturningId(null), []);
  const [activeIndex, setActiveIndex] = useState(initial.index);
  const [likedIds, setLikedIds] = useState(initial.likedIds);
  const [barChoice, setBarChoice] = useState(initial.barOpen);
  const barOpen = barChoice ?? roomy;
  const position = useSharedValue(initial.index);
  const openness = useSharedValue(initial.barOpen ? 1 : 0);
  const stack = useRef<RecipeStackHandle>(null);
  const [seenIds, setSeenIds] = useState<ReadonlySet<string>>(NO_IDS);

  // The first layout decides whether the bar starts open.
  const measured = stageHeight > 0;
  useEffect(() => {
    if (measured) openness.set(hasBar && barOpen ? 1 : 0);
    // Later changes to `barOpen` come from the bar, which animates them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measured, hasBar, roomy]);

  useEffect(() => {
    memory.current.arriving = false;
  }, [memory]);

  const lift = hasBar
    ? STEER_BAR_GAP + STEER_BAR_CLOSED + (barOpen ? STEER_BAR_REVEAL : 0)
    : 0;
  useEffect(() => {
    toastStack.setLift(lift);
    return () => toastStack.setLift(0);
  }, [lift]);

  const recipesRef = useRef(recipes);
  useEffect(() => {
    recipesRef.current = recipes;
  }, [recipes]);
  const reportActive = useCallback(
    (index: number) => {
      const current = recipesRef.current;
      setActiveIndex(index);
      memory.current.activeId = current[index]?.recipe_id ?? TAIL_ID;
      // Only the front card and the next one count as seen. A seen card may
      // start a paid photo generation.
      setSeenIds((previous) => {
        const next = new Set(previous);
        for (const recipe of current.slice(index, index + 2)) next.add(recipe.recipe_id);
        return next.size === previous.size ? previous : next;
      });
      onNearEnd(Math.min(index, current.length - 1));
    },
    [memory, onNearEnd],
  );

  const keepRemoved = useCallback(
    (next: readonly RemovedRecipes[]) => {
      view.removed = next;
      setRemoved(next);
    },
    [view],
  );
  useEffect(() => {
    view.removed ??= removed;
  }, [removed, view]);
  const remove = useCallback(
    (cause: RemovedRecipes["cause"], recipe: RecipeSuggestion, ids: readonly string[]) => {
      onDismiss(ids);
      keepRemoved([
        { id: `${cause}-${recipe.recipe_id}-${Date.now()}`, cause, recipe, ids },
        ...(view.removed ?? []),
      ]);
    },
    [keepRemoved, onDismiss, view],
  );
  const bringBack = useCallback(
    (entries: readonly RemovedRecipes[]) => {
      const liked = new Set(memory.current.likedIds);
      for (const { recipe } of entries) {
        liked.delete(recipe.recipe_id);
        onUnsteer(recipe);
      }
      memory.current.likedIds = liked;
      setLikedIds(liked);
      const [newest] = entries;
      if (newest?.ids.includes(newest.recipe.recipe_id)) {
        setReturningId(newest.recipe.recipe_id);
      }
      onRestore(entries.flatMap(({ ids }) => ids));
      keepRemoved((view.removed ?? []).filter((entry) => !entries.includes(entry)));
    },
    [keepRemoved, memory, onRestore, onUnsteer, view],
  );
  const finishSweep = useCallback(
    (ids: readonly string[], { direction, recipe }: SteerSignal) =>
      remove(direction, recipe, ids),
    [remove],
  );
  const { steer, exitDelayMs } = useRecipeSweep({
    recipes,
    reducedMotion,
    canLoadMore: !isExhausted && prefetchError === null,
    onSteer,
    onDismiss: finishSweep,
  });
  const steerFrom = useCallback(
    (direction: SteerDirection, recipe: RecipeSuggestion) => {
      const liked = new Set(memory.current.likedIds);
      if (direction === "more") liked.add(recipe.recipe_id);
      else liked.delete(recipe.recipe_id);
      memory.current.likedIds = liked;
      setLikedIds(liked);
      steer(direction, recipe);
    },
    [memory, steer],
  );
  const discard = useCallback(
    (recipe: RecipeSuggestion) => remove("discarded", recipe, [recipe.recipe_id]),
    [remove],
  );
  const chooseBar = useCallback(
    (open: boolean) => {
      memory.current.barOpen = open;
      setBarChoice(open);
    },
    [memory],
  );
  const goTo = useCallback((index: number) => stack.current?.goTo(index), []);

  const items = useMemo<RecipeStackItem[]>(() => {
    const cards: RecipeStackItem[] = recipes.map((recipe, index) => ({
      id: recipe.recipe_id,
      exitDelayMs: exitDelayMs(recipe.recipe_id),
      content: (
        <RecipeCard
          recipe={recipe}
          place={index + 1}
          count={recipes.length}
          photoEnabled={seenIds.has(recipe.recipe_id)}
          fullHeight={fullCardHeight}
          compact={!roomy || fontScale > 1.3}
          tight={fullCardHeight / fontScale < TIGHT_CARD}
          reducedMotion={reducedMotion}
          onPreview={onPreview}
          returning={recipe.recipe_id === returningId}
          onReturn={clearReturning}
          onCook={onCook}
          onDiscard={discard}
          onStep={(step) => goTo(index + step)}
          saved={savedIds.has(recipe.recipe_id)}
          onToggleSave={onToggleSave}
          isSavePending={isSavePending}
        />
      ),
    }));
    if (tail === "loading") {
      cards.push({
        id: TAIL_ID,
        content: <RecipeSkeletonCard reducedMotion={reducedMotion} />,
      });
    } else if (tail) {
      cards.push({
        id: TAIL_ID,
        content: (
          <View
            style={[
              styles.message,
              hasBar && [
                styles.messageCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ],
            ]}
          >
            {tail === "error" ? (
              <RecipeNotice
                compact={hasBar && !roomy}
                icon="cloud-off"
                tone="error"
                title={recipes.length ? "More recipes didn't load" : "Your recipes didn't load"}
                message="Check your connection and try again."
                actions={[
                  {
                    label: "Try again",
                    onPress: onRetryMore,
                    variant: "primary",
                    testID: "recipe-feed-more-retry",
                  },
                ]}
                testID="recipe-feed-error"
              />
            ) : (
              <RecipeFeedTerminator
                compact={hasBar && !roomy}
                ending={ending}
                diet={preferences.diet}
                onAddItems={onAddItems}
                onEditAnswers={onEditAnswers}
              />
            )}
          </View>
        ),
      });
    }
    return cards;
  }, [
    clearReturning,
    colors,
    discard,
    ending,
    exitDelayMs,
    fontScale,
    fullCardHeight,
    goTo,
    hasBar,
    isSavePending,
    onAddItems,
    onCook,
    onEditAnswers,
    onPreview,
    onRetryMore,
    onToggleSave,
    preferences.diet,
    recipes,
    reducedMotion,
    returningId,
    roomy,
    savedIds,
    seenIds,
    tail,
  ]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <RecipeUndo
        removed={removed}
        onBringBack={bringBack}
        margin={margin}
        maxHeight={stageHeight}
        reducedMotion={reducedMotion}
      >
        {header}
      </RecipeUndo>
      <View
        testID="recipe-feed-viewport"
        style={{
          flex: 1,
          marginBottom:
            tabBarHeight + STEER_BAR_GAP + (hasBar ? STEER_BAR_CLOSED : 0),
        }}
        onLayout={(event) => setStageHeight(event.nativeEvent.layout.height)}
      >
        <RecipeStack
          ref={stack}
          items={items}
          height={stageHeight}
          maxCardHeight={MAX_CARD_HEIGHT}
          insets={insets}
          edges={edges}
          margin={margin}
          openness={openness}
          reveal={STEER_BAR_REVEAL}
          position={position}
          initialIndex={initial.index}
          dealIn={initial.arriving}
          reducedMotion={reducedMotion}
          returningId={returningId}
          onActiveIndexChange={reportActive}
        />
      </View>
      {hasBar && (
        <RecipeSteerBar
          recipes={recipes}
          tail={tail}
          activeIndex={activeIndex}
          position={position}
          openness={openness}
          open={barOpen}
          onOpenChange={chooseBar}
          onSelect={goTo}
          onSteer={steerFrom}
          likedIds={likedIds}
          photoIds={seenIds}
          reducedMotion={reducedMotion}
          bottom={tabBarHeight + STEER_BAR_GAP}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  message: { flex: 1 },
  messageCard: {
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: "0 4px 20px rgba(27,31,28,0.08)",
  },
});

function RecipeFeedTerminator({
  compact,
  ending,
  diet,
  onAddItems,
  onEditAnswers,
}: {
  compact: boolean;
  ending: RecipeFeedEnding;
  diet?: string;
  onAddItems: () => void;
  onEditAnswers: () => void;
}) {
  const copy = recipeFeedEndingCopy(ending, diet);
  // More food is what helps when the kitchen fell short. Otherwise a new
  // request is the quickest way to more ideas.
  const add: NoticeAction = {
    label: "Add foods",
    onPress: onAddItems,
    variant: ending.kind === "empty" ? "primary" : "secondary",
    testID: "recipe-feed-add-items",
  };
  const change: NoticeAction = {
    label: "Change request",
    onPress: onEditAnswers,
    variant: ending.kind === "empty" ? "secondary" : "primary",
    testID: "recipe-feed-edit-answers",
  };
  return (
    <RecipeNotice
      compact={compact}
      icon={ending.kind === "empty" ? "shopping-bag" : "check-circle"}
      title={copy.title}
      message={copy.message}
      actions={ending.kind === "empty" ? [add, change] : [change, add]}
      testID="recipe-feed-end"
    />
  );
}
