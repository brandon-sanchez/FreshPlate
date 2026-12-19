import { Modal, PanResponder, ScrollView, Text, View } from "react-native";
import { useRef } from "react";
import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RecipePressable } from "@/components/recipe-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { useIsActiveCook } from "@/hooks/useActiveCook";
import type { RecipeSuggestion } from "@/types/recipes";
import FoodPhoto from "@/components/food-photo";
import RecipePhoto from "@/components/recipe-photo";
import RecipeStats from "@/components/recipe-stats";
import RecipeSteps from "@/components/recipe-steps";
import ReadinessPill from "@/components/recipe-readiness-pill";
import {
  cookButton,
  readinessByLine,
  type CookAgainGate,
} from "@/lib/cook-readiness";
import { formatIngredientAmount } from "@/lib/recipe-format";
import { isKitchenBasic } from "@/lib/recipes";
import { fontSize, lineHeight, radius } from "@/constants/theme";

type RecipeIngredientsSheetProps = {
  /** The recipe to preview; `null` hides the sheet. */
  recipe: RecipeSuggestion | null;
  /** Called when the user dismisses the sheet, and before it opens the full recipe or a cook. */
  onClose: () => void;
  /** Opens the full recipe after a drag up on the handle or its accessibility action. */
  onOpenDetail?: (recipe: RecipeSuggestion) => void;
  /**
   * Called by the primary button after the sheet closes: "Cook this" to start
   * a cook of `recipe`, or "Continue cooking" when `recipe` is already the
   * active cook.
   */
  onCook: (recipe: RecipeSuggestion) => void;
  /**
   * Gates "Cook this" on stock for a saved recipe and marks ingredients the
   * kitchen doesn't fully cover. Omit for feed recipes, which aren't gated.
   */
  cookAgain?: CookAgainGate;
};

/**
 * A bottom sheet that previews a recipe: its photo, title and stats, then
 * its ingredients and steps, in the order the full recipe shows them. Its
 * primary button starts a cook, or continues it when the recipe is the active cook.
 * With `cookAgain`, the button stays disabled until every tracked ingredient
 * is in stock in full. Dragging the handle up opens the full recipe.
 */
export default function RecipeIngredientsSheet({
  recipe,
  onClose,
  onOpenDetail,
  onCook,
  cookAgain,
}: RecipeIngredientsSheetProps) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const cooking = useIsActiveCook(recipe?.recipe_id);
  const button = cooking
    ? { label: "Continue cooking", enabled: true, note: null }
    : cookButton(cookAgain);
  const byLine = cookAgain?.readiness
    ? readinessByLine(cookAgain.readiness)
    : null;
  const startY = useRef(0);
  const recipeRef = useRef(recipe);
  recipeRef.current = recipe;
  const onCloseRef = useRef(onClose);
  const onOpenDetailRef = useRef(onOpenDetail);
  onCloseRef.current = onClose;
  onOpenDetailRef.current = onOpenDetail;
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        startY.current = event.nativeEvent.pageY;
      },
      onPanResponderRelease: (event) => {
        const currentRecipe = recipeRef.current;
        if (startY.current - event.nativeEvent.pageY > 48 && currentRecipe) {
          onCloseRef.current();
          onOpenDetailRef.current?.(currentRecipe);
        }
      },
    }),
  ).current;
  const sectionHeading = {
    color: colors.textMuted,
    fontFamily: fonts.bodyStrong,
    fontSize: fontSize.label,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  } as const;
  return (
    <Modal
      visible={recipe !== null}
      transparent
      animationType={reducedMotion ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "rgba(0,0,0,0.25)",
        }}
      >
        <RecipePressable
          accessibilityLabel="Close ingredients"
          onPress={onClose}
          style={{ flex: 1 }}
        />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: "80%",
            backgroundColor: colors.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            paddingBottom: insets.bottom + 20,
          }}
        >
          <View
            {...panResponder.panHandlers}
            testID="recipe-preview-drag-handle"
            accessible
            accessibilityRole="button"
            accessibilityLabel="View full recipe"
            accessibilityHint="Drag up to expand the recipe"
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={() => {
              if (!recipe) return;
              onClose();
              onOpenDetail?.(recipe);
            }}
            style={{
              alignSelf: "center",
              width: 44,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              marginTop: 10,
            }}
          >
            <View
              style={{
                width: 44,
                height: 6,
                borderRadius: radius.pill,
                backgroundColor: colors.border,
              }}
            />
          </View>
          <RecipePressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close ingredients"
            testID="recipe-ingredients-close"
            style={{
              position: "absolute",
              top: 10,
              right: 12,
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name="x" size={22} color={colors.text} />
          </RecipePressable>
          <ScrollView
            testID="recipe-ingredients-list"
            contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8 }}
          >
            <View style={{ gap: 12, paddingBottom: 20 }}>
              {recipe && (
                <RecipePhoto
                  recipeId={recipe.recipe_id}
                  title={recipe.title}
                  variant="sheet"
                  style={{ height: 180, borderRadius: radius.lg }}
                />
              )}
              <Text
                selectable
                style={{
                  fontFamily: fonts.display,
                  color: colors.text,
                  fontSize: fontSize.largeTitle,
                  lineHeight: lineHeight.largeTitle,
                }}
              >
                {recipe?.title}
              </Text>
              {recipe && <RecipeStats recipe={recipe} />}
            </View>
            <Text style={[sectionHeading, { marginBottom: 8 }]}>Ingredients</Text>
            {recipe?.ingredients.map((ingredient, index) => (
              <View
                key={`${ingredient.name}-${index}`}
                style={{
                  paddingVertical: 10,
                  gap: 12,
                  borderTopWidth: 0.5,
                  borderColor: colors.border,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <FoodPhoto
                  foodId={ingredient.inventory_item_id}
                  size={36}
                  enabled
                />
                <View style={{ flex: 1, gap: 5 }}>
                  <Text
                    selectable
                    style={{
                      fontFamily: fonts.bodyStrong,
                      color: colors.text,
                      fontSize: fontSize.body,
                    }}
                  >
                    {ingredient.name}
                  </Text>
                  {isKitchenBasic(ingredient) ? (
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        color: colors.textSubtle,
                        fontSize: fontSize.caption,
                      }}
                    >
                      Kitchen basic
                    </Text>
                  ) : null}
                  <ReadinessPill food={byLine?.get(index)} />
                </View>
                <Text
                  selectable
                  style={{
                    fontFamily: fonts.body,
                    color: colors.text,
                    fontSize: fontSize.callout,
                  }}
                >
                  {formatIngredientAmount(ingredient)}
                </Text>
              </View>
            ))}
            <Text style={[sectionHeading, { marginTop: 12, marginBottom: 8 }]}>Steps</Text>
            {recipe && <RecipeSteps steps={recipe.steps} />}
          </ScrollView>
          {recipe && button.note ? (
            <Text
              testID="recipe-preview-cook-note"
              style={{
                marginHorizontal: 20,
                marginTop: 12,
                textAlign: "center",
                fontFamily: fonts.body,
                color: colors.textMuted,
                fontSize: fontSize.label,
              }}
            >
              {button.note}
            </Text>
          ) : null}
          {recipe && (
            <RecipePressable
              disabled={!button.enabled}
              onPress={() => {
                onClose();
                onCook(recipe);
              }}
              accessibilityRole="button"
              accessibilityState={{ disabled: !button.enabled }}
              accessibilityLabel={
                cooking
                  ? `Continue cooking ${recipe.title}`
                  : `Cook ${recipe.title}${cookAgain?.cookedCount ? " again" : ""}`
              }
              testID="recipe-preview-cook"
              style={{
                margin: 20,
                marginTop: button.note ? 10 : 20,
                minHeight: 52,
                borderRadius: radius.lg,
                backgroundColor: colors.accent,
                opacity: button.enabled ? 1 : 0.6,
                flexDirection: "row",
                gap: 10,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="flame" size={18} color={colors.accentInk} />
              <Text
                style={{
                  color: colors.accentInk,
                  fontFamily: fonts.bodyStrong,
                  fontSize: fontSize.body,
                }}
              >
                {button.label}
              </Text>
            </RecipePressable>
          )}
        </View>
      </View>
    </Modal>
  );
}
