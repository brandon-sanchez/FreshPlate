import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useRouter } from "expo-router";
import RecipeAsk from "@/components/recipe-ask";
import RecipeDetail from "@/components/recipe-detail";
import RecipeFeed, { newFeedView, type RecipeFeedView } from "@/components/recipe-feed";
import RecipeGenerationLoader from "@/components/recipe-generation-loader";
import RecipeIngredientsSheet from "@/components/recipe-ingredients-sheet";
import RecipeNotice from "@/components/recipe-notice";
import {
  RecipeRequestLine,
  RecipeScreenHeader,
  type RecipeTab,
} from "@/components/recipe-screen-header";
import SavedRecipes from "@/components/saved-recipes";
import { showUndoToast } from "@/components/toastConfig";
import { useActiveCook, useIsActiveCook } from "@/hooks/useActiveCook";
import { useInventoryItems } from "@/hooks/useInventoryItems";
import { useRecipeFeed } from "@/hooks/useRecipeFeed";
import { useSavedRecipes } from "@/hooks/useSavedRecipes";
import { useTheme } from "@/hooks/useTheme";
import { countUsableFoods } from "@/lib/foodRows";
import { buildRecipeFeedSessionRequest, recipeRequestLabel } from "@/lib/recipes";
import Toast from "@/lib/toast";
import { useAuthStore } from "@/stores/auth";
import { useRecipeRequestStore } from "@/stores/recipeRequest";
import type { RecipePreferences, RecipeSuggestion } from "@/types/recipes";

/** Under this screen height, in points, a cook's banner takes the request line's place. */
const SHORT_SCREEN = 640;

/**
 * Shows the Recipes tab: the generated recipes, the household's saved
 * recipes, and the questions that say what to make.
 */
export default function RecipesScreen() {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const margin = width < 360 ? 16 : 24;
  const router = useRouter();
  const tabBarHeight = useBottomTabBarHeight();
  const inventory = useInventoryItems();
  const householdId = useAuthStore((s) => s.householdId);
  const [preferences, setPreferences] = useState<RecipePreferences>({});
  const feed = useRecipeFeed({ onSessionRestored: setPreferences });
  const saved = useSavedRecipes();
  const cook = useActiveCook();
  const [tab, setTab] = useState<RecipeTab>("for-you");
  const [asking, setAsking] = useState(false);
  // What the cook is changing, apart from the request the recipes on screen
  // were made for.
  const [draft, setDraft] = useState<RecipePreferences | null>(null);
  const feedView = useRef<RecipeFeedView>(newFeedView());
  const [detailRecipe, setDetailRecipe] = useState<RecipeSuggestion | null>(null);
  const [previewRecipe, setPreviewRecipe] = useState<RecipeSuggestion | null>(null);
  const detailCooking = useIsActiveCook(detailRecipe?.recipe_id);
  const items = useMemo(() => inventory.data ?? [], [inventory.data]);
  const foodCount = useMemo(() => countUsableFoods(items), [items]);
  const generate = useCallback(
    (nextPreferences: RecipePreferences) => {
      if (!householdId) return;
      Keyboard.dismiss();
      const normalizedPreferences = { ...nextPreferences };
      if (normalizedPreferences.occasion?.trim()) {
        normalizedPreferences.occasion = normalizedPreferences.occasion.trim();
      } else {
        delete normalizedPreferences.occasion;
      }
      setPreferences(normalizedPreferences);
      setDraft(null);
      setAsking(false);
      feedView.current = newFeedView({ barOpen: feedView.current.barOpen, arriving: true });
      feed.start(buildRecipeFeedSessionRequest(householdId, normalizedPreferences));
    },
    [feed, householdId],
  );

  const pendingRequest = useRecipeRequestStore((s) => s.pending);
  const clearPendingRequest = useRecipeRequestStore((s) => s.clear);
  // A stored feed restores its own answers when it loads, so a request
  // generated before then would have its text overwritten.
  const isLoadingKitchen = inventory.isPending || feed.isRestoring;
  const canShowFeed = householdId !== null && !inventory.isError;
  useEffect(() => {
    if (pendingRequest === null) return;
    // A request left pending behind an error would start a paid generation
    // whenever the kitchen loads again, long after the user asked.
    if (!canShowFeed) {
      clearPendingRequest();
      return;
    }
    if (isLoadingKitchen) return;
    clearPendingRequest();
    // An empty kitchen shows its own empty state, which has no request box.
    if (items.length === 0) return;
    setTab("for-you");
    generate({ ...preferences, occasion: pendingRequest });
  }, [
    pendingRequest,
    canShowFeed,
    isLoadingKitchen,
    clearPendingRequest,
    items.length,
    generate,
    preferences,
  ]);

  const toggleSave = async (recipe: RecipeSuggestion, isSaved: boolean) => {
    try {
      await saved.toggle({ recipe, saved: isSaved });
      return true;
    } catch {
      Toast.show({
        type: "error",
        text1: "Couldn't update saved recipes",
        text2: "Check your connection and try again.",
      });
      return false;
    }
  };
  const onToggleSave = (recipe: RecipeSuggestion, isSaved: boolean) =>
    void toggleSave(recipe, isSaved);
  const removeSaved = async (recipe: RecipeSuggestion) => {
    if (!(await toggleSave(recipe, true))) return;
    showUndoToast({
      text1: "Removed from saved",
      text2: recipe.title,
      onUndo: () => void toggleSave(recipe, false),
    });
  };
  const startCook = async (recipe: RecipeSuggestion) => {
    if (await cook.start(recipe)) setDetailRecipe(recipe);
  };
  const checklistAfterDismiss = useRef(false);
  const openChecklist = () =>
    router.push({ pathname: "/cook", params: { stage: "checklist" } });
  const detail = (
    <RecipeDetail
      recipe={detailRecipe}
      isSaved={detailRecipe !== null && saved.savedIds.has(detailRecipe.recipe_id)}
      isSavePending={saved.isToggling}
      onToggleSave={onToggleSave}
      onClose={() => {
        setPreviewRecipe(null);
        setDetailRecipe(null);
      }}
      cooking={detailCooking}
      cookPending={cook.pending}
      onCook={(recipe) => void startCook(recipe)}
      onDoneCooking={() => {
        setDetailRecipe(null);
        // iOS drops a screen presented while this modal is still sliding
        // away, so the checklist opens once it has dismissed. Android's
        // Modal has no onDismiss and needs no wait.
        if (Platform.OS === "ios") checklistAfterDismiss.current = true;
        else openChecklist();
      }}
      onDismiss={() => {
        if (!checklistAfterDismiss.current) return;
        checklistAfterDismiss.current = false;
        openChecklist();
      }}
    />
  );

  const header = <RecipeScreenHeader tab={tab} onTabChange={setTab} margin={margin} />;
  const addFoods = () => router.push("/(tabs)/inventory");
  const editRequest = () => {
    setDraft(preferences);
    setAsking(true);
  };

  const renderForYou = () => {
    if (isLoadingKitchen) {
      return (
        <RecipeNotice
          tone="busy"
          icon={inventory.isPending ? "shopping-bag" : "book-open"}
          title={inventory.isPending ? "Checking your foods" : "Getting your recipes"}
        />
      );
    }
    if (inventory.isError) {
      return (
        <RecipeNotice
          tone="error"
          icon="cloud-off"
          title="Your foods didn't load"
          message="Recipes are made from your foods. Check your connection and try again."
          actions={[
            {
              label: "Try again",
              variant: "primary",
              onPress: () => void inventory.refetch(),
            },
          ]}
        />
      );
    }
    if (!asking && (feed.status === "loading" || feed.isBootstrapping)) {
      return <RecipeGenerationLoader />;
    }
    if (items.length === 0) {
      return (
        <RecipeNotice
          icon="shopping-bag"
          title="Add some foods first"
          message="Recipes here are made from what you have at home."
          actions={[{ label: "Go to inventory", variant: "primary", onPress: addFoods }]}
        />
      );
    }
    if (!asking && feed.status === "error") {
      return (
        <RecipeNotice
          tone="error"
          icon="cloud-off"
          title="Those recipes didn't work out"
          message="Your request is still here. Try again in a moment."
          actions={[
            { label: "Try again", variant: "primary", onPress: feed.retry },
            { label: "Change request", variant: "secondary", onPress: editRequest },
          ]}
        />
      );
    }
    if (!asking && feed.status === "ready") {
      return (
        <RecipeFeed
          header={
            cook.activeCook && height < SHORT_SCREEN ? null : (
              <RecipeRequestLine
                request={recipeRequestLabel(foodCount, preferences)}
                onChange={editRequest}
                margin={margin}
              />
            )
          }
          recipes={feed.recipes}
          dismissedRecipes={feed.dismissedRecipes}
          preferences={preferences}
          isPrefetching={feed.isPrefetching}
          prefetchError={feed.prefetchError}
          isExhausted={feed.isExhausted}
          ending={feed.ending}
          tabBarHeight={tabBarHeight}
          margin={margin}
          memory={feedView}
          onDismiss={feed.dismiss}
          onRestore={feed.restore}
          onSteer={feed.steer}
          onUnsteer={feed.unsteer}
          onNearEnd={feed.maybePrefetch}
          onRetryMore={feed.retryPrefetch}
          onAddItems={addFoods}
          onEditAnswers={editRequest}
          savedIds={saved.savedIds}
          onToggleSave={onToggleSave}
          isSavePending={saved.isToggling}
          onPreview={setPreviewRecipe}
          onCook={(recipe) => void startCook(recipe)}
        />
      );
    }
    return (
      <RecipeAsk
        foodCount={foodCount}
        value={draft ?? preferences}
        onChange={setDraft}
        onSubmit={() => generate(draft ?? preferences)}
        onClose={
          asking && feed.status === "ready"
            ? () => {
                setDraft(null);
                setAsking(false);
              }
            : undefined
        }
        margin={margin}
        tabBarHeight={tabBarHeight}
      />
    );
  };

  // The ask and saved views and the feed fill the screen under the tab bar.
  // Everything else is centered in the space above it.
  const forYou = tab === "for-you" ? renderForYou() : null;
  const runsUnderTabBar =
    forYou?.type === RecipeFeed ||
    forYou?.type === RecipeAsk ||
    (tab === "saved" && !!saved.data?.length);
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      {header}
      <View style={[styles.screen, !runsUnderTabBar && { paddingBottom: tabBarHeight }]}>
        {forYou ?? (
          <SavedRecipes
            saved={saved}
            onOpen={setPreviewRecipe}
            onRemove={(recipe) => void removeSaved(recipe)}
            onBrowse={() => setTab("for-you")}
            margin={margin}
            tabBarHeight={tabBarHeight}
          />
        )}
      </View>
      <RecipeIngredientsSheet
        recipe={previewRecipe}
        onClose={() => setPreviewRecipe(null)}
        onOpenDetail={setDetailRecipe}
        onCook={(recipe) => void startCook(recipe)}
      />
      {detail}
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
