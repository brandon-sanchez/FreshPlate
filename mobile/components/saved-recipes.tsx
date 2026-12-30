import { FlatList, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { RecipePressable } from "@/components/recipe-motion";
import RecipeNotice from "@/components/recipe-notice";
import RecipePhoto from "@/components/recipe-photo";
import RecipeSaveButton from "@/components/recipe-save-button";
import { recipeStatsLabel } from "@/components/recipe-stats";
import { card, fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useSeenKeys } from "@/hooks/useSeenKeys";
import type { SavedRecipe, useSavedRecipes } from "@/hooks/useSavedRecipes";
import { useTheme } from "@/hooks/useTheme";
import { recipeFacts } from "@/lib/recipe-format";
import type { RecipeSuggestion } from "@/types/recipes";

type SavedRecipesProps = {
  saved: ReturnType<typeof useSavedRecipes>;
  /** Opens a recipe's preview. */
  onOpen: (recipe: RecipeSuggestion) => void;
  /** Takes a recipe out of the cookbook. */
  onRemove: (recipe: RecipeSuggestion) => void;
  /** Goes to the recipes, from the empty state. */
  onBrowse: () => void;
  /** Space left and right, in points. */
  margin: number;
  /** Height the tab bar covers at the bottom of the screen, in points. */
  tabBarHeight: number;
};

/** The household cookbook as two columns of photos, newest first. */
export default function SavedRecipes({
  saved,
  onOpen,
  onRemove,
  onBrowse,
  margin,
  tabBarHeight,
}: SavedRecipesProps) {
  // A saved recipe that is still in the user's feed may start a paid photo
  // generation, so only recipes that have been on screen request photos.
  const { width } = useWindowDimensions();
  const seen = useSeenKeys<SavedRecipe>((entry) => entry.recipe_id);
  if (saved.isPending) {
    return <RecipeNotice tone="busy" icon="bookmark" title="Opening your cookbook" />;
  }
  if (saved.isError) {
    return (
      <RecipeNotice
        tone="error"
        icon="cloud-off"
        title="Your cookbook didn't load"
        message="Check your connection and try again."
        actions={[
          { label: "Try again", variant: "primary", onPress: () => void saved.refetch() },
        ]}
      />
    );
  }
  if (!saved.data?.length) {
    return (
      <RecipeNotice
        icon="bookmark"
        title="Nothing saved yet"
        message="Tap Save on a recipe you like, and it waits for you here."
        actions={[{ label: "Find a recipe", variant: "primary", onPress: onBrowse }]}
      />
    );
  }
  return (
    <FlatList
      testID="saved-recipes-list"
      data={saved.data}
      keyExtractor={(entry) => entry.recipe_id}
      numColumns={2}
      columnWrapperStyle={styles.row}
      {...seen.listProps}
      contentContainerStyle={{
        paddingHorizontal: margin,
        paddingTop: spacing.sm,
        paddingBottom: tabBarHeight + spacing.xxl,
        gap: spacing.md,
      }}
      showsVerticalScrollIndicator={false}
      renderItem={({ item: entry }) => (
        <SavedCard
          recipe={entry.recipe}
          width={(width - 2 * margin - spacing.md) / 2}
          photoEnabled={seen.seen.has(entry.recipe_id)}
          disabled={saved.isToggling}
          onOpen={() => onOpen(entry.recipe)}
          onRemove={() => onRemove(entry.recipe)}
        />
      )}
    />
  );
}

function SavedCard({
  recipe,
  width,
  photoEnabled,
  disabled,
  onOpen,
  onRemove,
}: {
  recipe: RecipeSuggestion;
  width: number;
  photoEnabled: boolean;
  disabled: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View style={{ width }}>
      <RecipePressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${recipe.title}. ${recipeStatsLabel(recipe)}`}
        style={[card, styles.card, { backgroundColor: colors.surface }]}
      >
        <RecipePhoto
          recipeId={recipe.recipe_id}
          title={recipe.title}
          variant="card"
          enabled={photoEnabled}
          style={styles.photo}
        />
        <View style={styles.text}>
          <Text
            numberOfLines={4}
            style={[styles.title, { color: colors.text, fontFamily: fonts.display }]}
          >
            {recipe.title}
          </Text>
          <Text style={[styles.facts, { color: colors.textMuted, fontFamily: fonts.body }]}>
            {recipeFacts(recipe)}
          </Text>
        </View>
      </RecipePressable>
      <RecipeSaveButton
        variant="round"
        saved
        title={recipe.title}
        disabled={disabled}
        onPress={onRemove}
        testID={`saved-remove-${recipe.recipe_id}`}
        style={styles.save}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.md },
  card: { flex: 1, borderCurve: "continuous", overflow: "hidden" },
  photo: { aspectRatio: 1.15 },
  text: { flex: 1, padding: spacing.md, gap: spacing.sm, justifyContent: "space-between" },
  title: { fontSize: fontSize.heading, lineHeight: lineHeight.heading, letterSpacing: -0.2 },
  facts: { fontSize: fontSize.label, lineHeight: lineHeight.label },
  save: { position: "absolute", top: spacing.sm, right: spacing.sm, borderRadius: radius.pill },
});
