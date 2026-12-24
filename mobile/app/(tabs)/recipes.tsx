import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import Feather from "@expo/vector-icons/Feather";
import Toast from "@/lib/toast";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useIsFocused } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useTheme } from "@/hooks/useTheme";
import { useInventoryItems } from "@/hooks/useInventoryItems";
import { countUsableFoods } from "@/lib/foodRows";
import { useRecipeFeed } from "@/hooks/useRecipeFeed";
import { useSavedRecipes, type SavedRecipe } from "@/hooks/useSavedRecipes";
import { useActiveCook, useIsActiveCook } from "@/hooks/useActiveCook";
import { useCookCounts } from "@/hooks/useCookCounts";
import { useRecipeReadiness } from "@/hooks/useRecipeReadiness";
import { useSeenKeys } from "@/hooks/useSeenKeys";
import { useAuthStore } from "@/stores/auth";
import { useRecipeRequestStore } from "@/stores/recipeRequest";
import {
  buildRecipeFeedSessionRequest,
  countAnsweredPreferences,
} from "@/lib/recipes";
import { cookButton, cookedLabel, type CookGate } from "@/lib/cook-readiness";
import type { RecipePreferences, RecipeSuggestion } from "@/types/recipes";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import LoadingState from "@/components/LoadingState";
import RecipeFeed from "@/components/recipe-feed";
import RecipeGenerationLoader from "@/components/recipe-generation-loader";
import RecipePreferenceFlow from "@/components/recipe-preference-flow";
import RecipeActionButton from "@/components/recipe-action-button";
import RecipeContextComposer from "@/components/recipe-context-composer";
import { RecipePressable } from "@/components/recipe-motion";
import RecipeIngredientsSheet from "@/components/recipe-ingredients-sheet";
import { RecipeScreenHeader } from "@/components/recipe-screen-header";
import RecipeDetail from "@/components/recipe-detail";
import RecipePhoto from "@/components/recipe-photo";
import { fontSize, lineHeight, radius } from "@/constants/theme";

type OpenRecipe = {
  recipe: RecipeSuggestion;
  stage: "checkingSwipe" | "previewSheet" | "fullRecipe";
};

const SWIPE_CHECK_LIMIT_MS = 1000;

/**
 * Shows the Recipes tab: the generated recipe feed, the household's saved
 * recipes, and the questions that tune the feed. A recipe opened from the feed
 * or the saved list, or swiped right in the feed, is checked against the
 * kitchen before it can be cooked. A swipe starts the cook only if the check
 * passes within `SWIPE_CHECK_LIMIT_MS`; otherwise it opens the preview, where
 * the cook button takes over.
 */
export default function RecipesScreen() {
  const router = useRouter();
  const saved = useSavedRecipes();
  const cook = useActiveCook();
  const isFocused = useIsFocused();
  const [opened, setOpened] = useState<OpenRecipe | null>(null);
  const openRecipe = opened?.recipe ?? null;
  const swipedRecipe = opened?.stage === "checkingSwipe" ? opened.recipe : null;
  const previewRecipe = opened?.stage === "previewSheet" ? opened.recipe : null;
  const detailRecipe = opened?.stage === "fullRecipe" ? opened.recipe : null;
  const detailCooking = useIsActiveCook(detailRecipe?.recipe_id);
  const cookCounts = useCookCounts();
  const readiness = useRecipeReadiness(openRecipe);
  const cookGate: CookGate = {
    readiness: readiness.data,
    failed: readiness.isError,
    cookedCount: openRecipe ? (cookCounts.data?.get(openRecipe.recipe_id) ?? 0) : 0,
  };
  const toggleSave = (recipe: RecipeSuggestion, isSaved: boolean) => {
    void saved.toggle({ recipe, saved: isSaved }).catch(() => {
      Toast.show({
        type: "error",
        text1: "Couldn't update saved recipes",
        text2: "Check your connection and try again.",
      });
    });
  };
  const startCook = useCallback(
    async (recipe: RecipeSuggestion) => {
      if (await cook.start(recipe)) setOpened({ recipe, stage: "fullRecipe" });
    },
    [cook],
  );
  const cookFromSwipe = (recipe: RecipeSuggestion) => {
    if (cook.activeCook?.recipe.recipe_id === recipe.recipe_id) {
      void startCook(recipe);
    } else {
      setOpened({ recipe, stage: "checkingSwipe" });
    }
  };
  const cancelSwipe = useCallback(
    () => setOpened((current) => (current?.stage === "checkingSwipe" ? null : current)),
    [],
  );
  const previewSwiped = useCallback(
    () =>
      setOpened((current) =>
        current?.stage === "checkingSwipe"
          ? { ...current, stage: "previewSheet" }
          : current,
      ),
    [],
  );
  const checkAnswered = readiness.data !== undefined || readiness.isError;
  const canCook = cookButton(cookGate).enabled;
  useEffect(() => {
    if (!swipedRecipe) return;
    if (!isFocused) {
      cancelSwipe();
    } else if (checkAnswered && canCook) {
      cancelSwipe();
      void startCook(swipedRecipe);
    } else if (checkAnswered) {
      previewSwiped();
    }
  }, [swipedRecipe, isFocused, checkAnswered, canCook, cancelSwipe, previewSwiped, startCook]);
  useEffect(() => {
    if (!swipedRecipe) return;
    const limit = setTimeout(previewSwiped, SWIPE_CHECK_LIMIT_MS);
    return () => clearTimeout(limit);
  }, [swipedRecipe, previewSwiped]);
  const checklistAfterDismiss = useRef(false);
  const openChecklist = () =>
    router.push({ pathname: "/cook", params: { stage: "checklist" } });
  return (
    <>
      <RecipesContent
        saved={saved}
        cookCounts={cookCounts.data}
        onToggleSave={toggleSave}
        onPreview={(recipe) => setOpened({ recipe, stage: "previewSheet" })}
        onCook={cookFromSwipe}
        onCancelSwipe={cancelSwipe}
      />
      <RecipeIngredientsSheet
        recipe={previewRecipe}
        onClose={() => setOpened(null)}
        onOpenDetail={(recipe) => setOpened({ recipe, stage: "fullRecipe" })}
        onCook={(recipe) => void startCook(recipe)}
        cookGate={cookGate}
      />
      <RecipeDetail
        recipe={detailRecipe}
        isSaved={detailRecipe !== null && saved.savedIds.has(detailRecipe.recipe_id)}
        isSavePending={saved.isToggling}
        onToggleSave={toggleSave}
        onClose={() => setOpened(null)}
        cooking={detailCooking}
        cookPending={cook.pending}
        onCook={(recipe) => void startCook(recipe)}
        cookGate={cookGate}
        onDoneCooking={() => {
          setOpened(null);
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
    </>
  );
}

type RecipesContentProps = {
  saved: ReturnType<typeof useSavedRecipes>;
  cookCounts: Map<string, number> | undefined;
  onToggleSave: (recipe: RecipeSuggestion, saved: boolean) => void;
  onPreview: (recipe: RecipeSuggestion) => void;
  onCook: (recipe: RecipeSuggestion) => void;
  /** Drops a right swipe still waiting for its kitchen check, if there is one. */
  onCancelSwipe: () => void;
};

function RecipesContent({ saved, cookCounts, onToggleSave, onPreview, onCook, onCancelSwipe }: RecipesContentProps) {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const tabBarHeight = useBottomTabBarHeight();
  const inventory = useInventoryItems();
  const householdId = useAuthStore((s) => s.householdId);
  const [preferences, setPreferences] = useState<RecipePreferences>({});
  const feed = useRecipeFeed({ onSessionRestored: setPreferences });
  const [tab, setTab] = useState<"for-you" | "saved">("for-you");
  const [flowOpen, setFlowOpen] = useState(false);
  const items = useMemo(() => inventory.data ?? [], [inventory.data]);
  const ingredientCount = useMemo(() => countUsableFoods(items), [items]);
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
      setFlowOpen(false);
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

  const openQuestions = () => {
    onCancelSwipe();
    setFlowOpen(true);
  };

  const header = (
    <>
      <RecipeScreenHeader />
      <RecipeTabs
        tab={tab}
        onChange={(nextTab) => {
          onCancelSwipe();
          setTab(nextTab);
        }}
      />
    </>
  );

  if (tab === "saved") {
    return <View style={[styles.stateContainer, { backgroundColor: colors.bg, paddingBottom: tabBarHeight }]}>
      {header}
      <SavedRecipesContent saved={saved} cookCounts={cookCounts} onOpen={onPreview} />
    </View>;
  }

  if (inventory.isPending || feed.isRestoring) {
    return (
      <View
        style={[
          styles.stateContainer,
          { backgroundColor: colors.bg },
        ]}
      >
        {header}
        <LoadingState
          label={inventory.isPending ? "Loading your fridge..." : "Loading your recipes..."}
        />
      </View>
    );
  }

  if (inventory.isError) {
    return (
      <View
        style={[
          styles.stateContainer,
          { backgroundColor: colors.bg },
        ]}
      >
        {header}
        <ErrorState onRetry={() => inventory.refetch()} />
      </View>
    );
  }

  if (flowOpen) {
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[
          styles.stateContainer,
          {
            backgroundColor: colors.bg,
            paddingBottom: tabBarHeight,
          },
        ]}
      >
        {header}
        <RecipePreferenceFlow
          initialPreferences={preferences}
          onComplete={generate}
          onCancel={() => setFlowOpen(false)}
        />
      </KeyboardAvoidingView>
    );
  }

  if (feed.status === "loading" || feed.isBootstrapping) {
    return (
      <View
        style={[
          styles.stateContainer,
          {
            backgroundColor: colors.bg,
            paddingBottom: tabBarHeight,
          },
        ]}
      >
        {header}
        <RecipeGenerationLoader />
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <View
        style={[
          styles.stateContainer,
          { backgroundColor: colors.bg },
        ]}
      >
        {header}
        <EmptyState
          icon={
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: radius.pill,
                backgroundColor: colors.accentSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FontAwesome name="cutlery" size={24} color={colors.accent} />
            </View>
          }
          title="Let's find something to cook"
          message="Add some items to your inventory first"
          ctaLabel="Go to inventory"
          onCtaPress={() => router.push("/(tabs)/inventory")}
        />
      </View>
    );
  }

  if (feed.status === "error") {
    return (
      <View
        style={[
          styles.stateContainer,
          { backgroundColor: colors.bg },
        ]}
      >
        {header}
        <ErrorState
          title="We couldn't generate recipes"
          message="The AI kitchen is unavailable right now. Your answers are still here to try again."
          onRetry={feed.retry}
        />
      </View>
    );
  }

  if (feed.status === "ready") {
    return (
      <RecipeFeed
        header={header}
        recipes={feed.recipes}
        itemCount={ingredientCount}
        preferences={preferences}
        isPrefetching={feed.isPrefetching}
        prefetchError={feed.prefetchError}
        isExhausted={feed.isExhausted}
        ending={feed.ending}
        bottomInset={tabBarHeight + 28}
        onAsk={openQuestions}
        onDismiss={feed.dismiss}
        onRestore={feed.restore}
        onSteer={feed.steer}
        onNearEnd={feed.maybePrefetch}
        onRetryMore={feed.retryPrefetch}
        onAddItems={() => router.push("/(tabs)/inventory")}
        onEditAnswers={openQuestions}
        savedIds={saved.savedIds}
        onToggleSave={onToggleSave}
        isSavePending={saved.isToggling}
        onPreview={onPreview}
        onCook={onCook}
        onCancelSwipe={onCancelSwipe}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ paddingBottom: tabBarHeight + 28 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {header}

        <View style={[styles.promptCard, { borderColor: colors.border }]}>
          <View style={styles.kitchenLabel}>
            <Feather name="feather" size={15} color={colors.accent} />
            <Text
              style={[
                styles.kitchenLabelText,
                { color: colors.accent, fontFamily: fonts.bodyStrong },
              ]}
            >
              {ingredientCount} {ingredientCount === 1 ? "ingredient" : "ingredients"}{" "}
              to start with
            </Text>
          </View>
          <Text
            style={[
              styles.promptTitle,
              { color: colors.text, fontFamily: fonts.display },
            ]}
          >
            What sounds{"\n"}good today?
          </Text>
          <Text
            style={[
              styles.promptText,
              { color: colors.textMuted, fontFamily: fonts.body },
            ]}
          >
            Turn what you have into something you want to cook.
          </Text>
        </View>

        <View style={styles.buttonStack}>
          <Text
            style={[
              styles.composerLabel,
              { color: colors.textMuted, fontFamily: fonts.bodyStrong },
            ]}
          >
            Have something in mind?
          </Text>
          <RecipeContextComposer
            value={preferences.occasion ?? ""}
            onChangeText={(occasion) =>
              setPreferences((previous) => ({ ...previous, occasion }))
            }
            onSubmit={() => generate(preferences)}
            testID="recipe-session-context"
          />
          <RecipeActionButton
            label={
              preferences.occasion?.trim()
                ? "Generate my recipes"
                : "Generate from my fridge"
            }
            onPress={() => generate(preferences)}
            testID="recipe-generate"
            style={styles.primaryAction}
          />
          <RecipePressable
            onPress={() => setFlowOpen(true)}
            accessibilityRole="button"
            style={styles.secondaryAction}
          >
            <Feather name="sliders" size={15} color={colors.accent} />
            <Text
              style={[
                styles.secondaryActionText,
                { color: colors.text, fontFamily: fonts.bodyStrong },
              ]}
            >
              {countAnsweredPreferences(preferences) > 0
                ? "Edit session answers"
                : "Ask me questions first"}
            </Text>
            <Feather name="arrow-right" size={15} color={colors.accent} />
          </RecipePressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  stateContainer: {
    flex: 1,
  },
  promptCard: {
    marginHorizontal: 24,
    marginTop: 16,
    paddingTop: 24,
    paddingBottom: 32,
    borderTopWidth: 1,
  },
  kitchenLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 20,
  },
  kitchenLabelText: { fontSize: fontSize.caption, lineHeight: 18 },
  promptTitle: {
    fontSize: fontSize.display,
    lineHeight: lineHeight.display,
    letterSpacing: -1.2,
  },
  promptText: {
    fontSize: fontSize.body,
    lineHeight: 23,
    marginTop: 14,
    maxWidth: 290,
  },
  buttonStack: {
    marginHorizontal: 24,
    marginTop: 4,
    gap: 12,
  },
  composerLabel: { fontSize: fontSize.label, lineHeight: 20, marginLeft: 2 },
  primaryAction: {
    marginTop: 8,
  },
  secondaryAction: {
    minHeight: 50,
    borderRadius: radius.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryActionText: {
    fontSize: fontSize.callout,
  },
  tabs: { flexDirection: "row", marginHorizontal: 24, padding: 4, borderRadius: radius.md, marginBottom: 18 },
  tab: { flex: 1, minHeight: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: fontSize.label },
});

function SavedRecipeRow({ recipe, cookedCount, photoEnabled, onRemove, disabled, onOpen }: { recipe: RecipeSuggestion; cookedCount: number; photoEnabled: boolean; onRemove: () => void; disabled: boolean; onOpen: () => void }) {
  const { colors, fonts } = useTheme();
  return <RecipePressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${recipe.title}`} style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: 12, gap: 8, borderWidth: 1, borderColor: colors.border, flexDirection: "row" }}>
    <RecipePhoto recipeId={recipe.recipe_id} title={recipe.title} variant="thumbnail" enabled={photoEnabled} style={{ width: 110, height: 110, borderRadius: radius.md }} />
    <View style={{ flex: 1, gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "center" }}><Text style={{ flex: 1, color: colors.text, fontFamily: fonts.display, fontSize: fontSize.title }}>{recipe.title}</Text><RecipePressable onPress={onRemove} disabled={disabled} accessibilityRole="button" accessibilityLabel={`Remove ${recipe.title} from saved recipes`} style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}><FontAwesome name="bookmark" size={20} color={colors.accent} /></RecipePressable></View>
    <Text style={{ color: colors.textMuted, fontFamily: fonts.body, fontSize: fontSize.label }}>{recipe.servings} servings · {recipe.cook_time_minutes} min</Text>
    <Text style={{ color: colors.accent, fontFamily: fonts.bodyStrong, fontSize: fontSize.caption }}>{cookedLabel(cookedCount) ?? "Household cookbook"}</Text>
    </View>
  </RecipePressable>;
}

function RecipeTabs({ tab, onChange }: { tab: "for-you" | "saved"; onChange: (tab: "for-you" | "saved") => void }) {
  const { colors, fonts } = useTheme();
  return <View style={[styles.tabs, { backgroundColor: colors.surfaceAlt }]}>
    {(["for-you", "saved"] as const).map((value) => <RecipePressable key={value} onPress={() => onChange(value)} accessibilityRole="tab" accessibilityLabel={value === "for-you" ? "For you recipes" : "Saved recipes"} accessibilityState={{ selected: tab === value }} style={[styles.tab, tab === value && { backgroundColor: colors.surface }]}><Text style={[styles.tabText, { color: tab === value ? colors.accent : colors.textMuted, fontFamily: fonts.bodyStrong }]}>{value === "for-you" ? "For you" : "Saved"}</Text></RecipePressable>)}
  </View>;
}

function SavedRecipesContent({ saved, cookCounts, onOpen }: { saved: ReturnType<typeof useSavedRecipes>; cookCounts: Map<string, number> | undefined; onOpen: (recipe: RecipeSuggestion) => void }) {
  const { colors } = useTheme();
  // A saved recipe that is still in the user's feed may start a paid photo
  // generation, so only rows that have been on screen request photos.
  const seenRows = useSeenKeys<SavedRecipe>((entry) => entry.recipe_id);
  if (saved.isPending) return <LoadingState label="Loading your cookbook..." />;
  if (saved.isError) return <ErrorState onRetry={() => saved.refetch()} />;
  if (!saved.data?.length) return <EmptyState icon={<View style={{ width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}><Feather name="bookmark" size={24} color={colors.accent} /></View>} title="Nothing saved yet" message="Tap the bookmark on any recipe to keep it in your household cookbook" />;
  return <FlatList testID="saved-recipes-list" data={saved.data} keyExtractor={(entry) => entry.recipe_id} {...seenRows.listProps} contentContainerStyle={{ padding: 24, gap: 12 }} showsVerticalScrollIndicator={false} renderItem={({ item: entry }) => <SavedRecipeRow recipe={entry.recipe} cookedCount={cookCounts?.get(entry.recipe_id) ?? 0} photoEnabled={seenRows.seen.has(entry.recipe_id)} disabled={saved.isToggling} onOpen={() => onOpen(entry.recipe)} onRemove={() => { void saved.toggle({ recipe: entry.recipe, saved: true }).catch(() => Toast.show({ type: "error", text1: "Couldn't update saved recipes", text2: "Check your connection and try again." })); }} />} />;
}
