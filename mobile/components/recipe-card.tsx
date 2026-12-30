import { memo, useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import RecipeCardSwipe, {
  SWIPE_COOK_LABEL,
  SWIPE_DISCARD_LABEL,
} from "@/components/recipe-card-swipe";
import { RecipeActivity, RecipePressable } from "@/components/recipe-motion";
import RecipePhoto from "@/components/recipe-photo";
import RecipeSaveButton from "@/components/recipe-save-button";
import { recipeStatsLabel } from "@/components/recipe-stats";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useIsActiveCook } from "@/hooks/useActiveCook";
import { useTheme } from "@/hooks/useTheme";
import { recipeFacts } from "@/lib/recipe-format";
import type { RecipeSuggestion } from "@/types/recipes";

type RecipeCardProps = {
  /** The recipe the card shows. */
  recipe: RecipeSuggestion;
  /** The card's place in the stack, from 1, for screen readers. */
  place: number;
  /** How many recipes the stack holds, for screen readers. */
  count: number;
  /** Lets the photo request run; a first request may start a paid generation. */
  photoEnabled: boolean;
  /**
   * The card's tallest height in points. The photo is drawn for it once, and
   * a shorter card shows less of the photo.
   */
  fullHeight: number;
  /** Uses the smaller title and leaves out the description, for short screens. */
  compact: boolean;
  /**
   * Leaves only one line of the title, the time and the buttons, for large
   * text on a short screen.
   */
  tight: boolean;
  reducedMotion: boolean;
  /** Opens the preview sheet; called when the card is tapped. */
  onPreview: (recipe: RecipeSuggestion) => void;
  /** Slides the card in from the left as it mounts, after an Undo. */
  returning?: boolean;
  /** Called once a returning card has started its slide. */
  onReturn?: () => void;
  /** Starts a cook; called by the button, a right swipe or the screen reader action. */
  onCook: (recipe: RecipeSuggestion) => void;
  /**
   * Takes the card out of the stack; called once a left swipe has thrown it
   * off the screen, or by the "Not this" screen reader action.
   */
  onDiscard: (recipe: RecipeSuggestion) => void;
  /** Moves the stack by one card, for the screen reader actions. */
  onStep: (step: 1 | -1) => void;
  /** Whether the recipe is in the household cookbook. */
  saved: boolean;
  /** Called by the bookmark with the recipe's current saved state. */
  onToggleSave: (recipe: RecipeSuggestion, saved: boolean) => void;
  /** Blocks the bookmark while a save or unsave is in flight. */
  isSavePending: boolean;
};

/**
 * One recipe in the stack: its photo with the save button, the title, what it
 * uses up, the time and servings, and a button that starts cooking. The text
 * keeps its size and the photo fills what is left. A tap anywhere else opens
 * the preview, a right swipe starts a cook and a left swipe discards the card.
 */
const RecipeCard = memo(function RecipeCard({
  recipe,
  place,
  count,
  photoEnabled,
  fullHeight,
  compact,
  tight,
  reducedMotion,
  onPreview,
  returning,
  onReturn,
  onCook,
  onDiscard,
  onStep,
  saved,
  onToggleSave,
  isSavePending,
}: RecipeCardProps) {
  const { colors, fonts } = useTheme();
  const [cameBack] = useState(returning);
  const cooking = useIsActiveCook(recipe.recipe_id);
  const [textHeight, setTextHeight] = useState(compact ? 142 : 220);
  const cook = useCallback(() => onCook(recipe), [onCook, recipe]);
  const discard = useCallback(() => onDiscard(recipe), [onDiscard, recipe]);
  const preview = () => onPreview(recipe);
  const photoHeight = Math.max(0, fullHeight - textHeight);
  return (
    <RecipeCardSwipe
      testKey={recipe.recipe_id}
      reducedMotion={reducedMotion}
      returning={returning}
      onReturn={onReturn}
      onCook={cook}
      onDiscard={discard}
    >
      {/* Pressable is an accessibility element by default, which would merge
          the buttons into one target. The summary below is the card's screen
          reader element. */}
      <RecipePressable
        accessible={false}
        focusable={false}
        opaque
        onPress={preview}
        unstable_pressDelay={CARD_PRESS_DELAY_MS}
        testID={"recipe-card-open-" + recipe.recipe_id}
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View
          testID={"recipe-card-" + recipe.recipe_id}
          style={[styles.photo, { backgroundColor: colors.accentSoft }]}
        >
          <RecipePhoto
            recipeId={recipe.recipe_id}
            title={recipe.title}
            variant="card"
            enabled={photoEnabled}
            fadeIn={!cameBack}
            style={[styles.photoFill, { height: photoHeight, marginTop: -photoHeight / 2 }]}
          />
        </View>
        <View
          onLayout={(event) => setTextHeight(event.nativeEvent.layout.height)}
          style={compact ? styles.compactText : styles.text}
        >
          <View
            accessible
            focusable
            accessibilityRole="button"
            accessibilityLabel={cardSummaryLabel(recipe, place, count)}
            accessibilityHint="Opens the recipe preview"
            onAccessibilityTap={preview}
            accessibilityActions={CARD_ACTIONS}
            onAccessibilityAction={({ nativeEvent }) => {
              const actions: Record<string, () => void> = {
                activate: preview,
                [SWIPE_COOK_LABEL]: cook,
                [SWIPE_DISCARD_LABEL]: discard,
                [NEXT_LABEL]: () => onStep(1),
                [PREVIOUS_LABEL]: () => onStep(-1),
              };
              actions[nativeEvent.actionName]?.();
            }}
            testID={"recipe-card-preview-" + recipe.recipe_id}
            style={{ gap: compact ? 5 : spacing.sm }}
          >
            <Text
              numberOfLines={tight ? 1 : 2}
              maxFontSizeMultiplier={tight ? 1.3 : undefined}
              style={[
                compact ? styles.compactTitle : styles.title,
                tight && styles.besideSave,
                { fontFamily: fonts.display, color: colors.text },
              ]}
            >
              {recipe.title}
            </Text>
            {!compact && recipe.headnote ? (
              <Text
                numberOfLines={2}
                style={[
                  styles.headnote,
                  { fontFamily: fonts.body, color: colors.textMuted },
                ]}
              >
                {recipe.headnote}
              </Text>
            ) : null}
            {!tight && <UsesUp recipe={recipe} lines={compact ? 1 : 2} />}
          </View>
          <View style={styles.footer}>
            <Text
              style={[
                styles.facts,
                { fontFamily: fonts.body, color: colors.textMuted },
              ]}
            >
              {recipeFacts(recipe)}
            </Text>
            {/* Keeps a touch beside or on the disabled button from opening
                the preview behind it. */}
            <View onStartShouldSetResponder={claimTouch}>
              <RecipePressable
                onPress={cook}
                accessibilityRole="button"
                accessibilityLabel={
                  cooking ? `Continue cooking ${recipe.title}` : `Cook ${recipe.title}`
                }
                testID={"recipe-card-cook-" + recipe.recipe_id}
                style={[styles.cook, { backgroundColor: colors.accent }]}
              >
                <Ionicons name="flame" size={16} color={colors.accentInk} />
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[
                    styles.cookLabel,
                    { fontFamily: fonts.bodyStrong, color: colors.accentInk },
                  ]}
                >
                  {cooking ? "Continue" : SWIPE_COOK_LABEL}
                </Text>
              </RecipePressable>
            </View>
          </View>
        </View>
        <View onStartShouldSetResponder={claimTouch} style={compact ? styles.compactSave : styles.save}>
          <RecipeSaveButton
            variant="pill"
            saved={saved}
            title={recipe.title}
            disabled={isSavePending}
            onPress={() => onToggleSave(recipe, saved)}
            testID={"recipe-card-save-" + recipe.recipe_id}
          />
        </View>
      </RecipePressable>
    </RecipeCardSwipe>
  );
});

export default RecipeCard;

const claimTouch = () => true;

// Holds off the card's press-in shrink long enough for a swipe to start, so
// the card doesn't shrink at the beginning of every swipe.
const CARD_PRESS_DELAY_MS = 90;

const NEXT_LABEL = "Next recipe";
const PREVIOUS_LABEL = "Previous recipe";

// iOS reaches the summary through `onAccessibilityTap`; Android also needs the
// standard activate action, which on iOS would show up as an extra "activate"
// entry in the VoiceOver rotor. On the New Architecture, VoiceOver reads a
// custom action's `name` and ignores its `label`, so the names are the words
// spoken.
const CARD_ACTIONS = [
  ...(Platform.OS === "android" ? [{ name: "activate" as const }] : []),
  ...[NEXT_LABEL, PREVIOUS_LABEL, SWIPE_COOK_LABEL, SWIPE_DISCARD_LABEL].map(
    (name) => ({ name, label: name }),
  ),
];

/** Builds what a screen reader says for the card's summary. */
function cardSummaryLabel(recipe: RecipeSuggestion, place: number, count: number) {
  const parts = [`Recipe ${place} of ${count}`, recipe.title, recipeStatsLabel(recipe)];
  if (recipe.saves_expiring.length > 0) {
    parts.push(`Uses up ${recipe.saves_expiring.join(", ")}`);
  }
  return parts.join(". ");
}

/** The width of an average letter in this line, in points at the default text size. */
const LETTER_WIDTH = 7.4;
/** The least of a food's name that still says what it is, in letters. */
const MIN_LETTERS = 12;
/** What a card takes from the screen's width around the names, in points. */
const AROUND_NAMES = 78;

/**
 * Returns the foods that fit in a number of letters, whole names only, with a
 * count of the rest. The first one is always there, cut short if it must be.
 */
export function foodsThatFit(foods: readonly string[], letters: number): string {
  for (let shown = foods.length; shown > 1; shown -= 1) {
    const rest = foods.length - shown;
    const text = foods.slice(0, shown).join(", ") + (rest > 0 ? ` + ${rest} more` : "");
    if (text.length <= letters) return text;
  }
  const [first = "", ...others] = foods;
  if (others.length === 0) return first;
  const rest = ` + ${others.length} more`;
  const room = Math.max(MIN_LETTERS, Math.floor(letters) - rest.length);
  return (first.length > room ? `${first.slice(0, room - 1).trimEnd()}…` : first) + rest;
}

/** Names the foods about to go off that a recipe uses, or shows nothing. */
export function UsesUp({
  recipe,
  lines = 1,
}: {
  recipe: RecipeSuggestion;
  /** Lines before the text is cut off. */
  lines?: number;
}) {
  const { colors, fonts } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  if (recipe.saves_expiring.length === 0) return null;
  const letters =
    (lines * (width - AROUND_NAMES)) / (LETTER_WIDTH * fontScale) - "Uses up ".length;
  return (
    <View style={styles.usesUp}>
      <View style={styles.usesUpIcon}>
        <Feather name="clock" size={14} color={colors.warn} />
      </View>
      <Text
        numberOfLines={lines}
        style={[styles.usesUpText, { fontFamily: fonts.body, color: colors.text }]}
      >
        Uses up {foodsThatFit(recipe.saves_expiring, letters)}
      </Text>
    </View>
  );
}

/**
 * The card at the end of the stack while more recipes are on the way, with
 * the same shape as a recipe card. Its lines pulse unless Reduce Motion is on.
 */
export function RecipeSkeletonCard({ reducedMotion }: { reducedMotion: boolean }) {
  const { colors, fonts } = useTheme();
  const opacity = useSharedValue(0.9);
  useEffect(() => {
    if (reducedMotion) opacity.set(0.7);
    else {
      opacity.set(
        withRepeat(
          withTiming(0.45, { duration: 850, easing: Easing.inOut(Easing.quad) }),
          -1,
          true,
        ),
      );
    }
    return () => cancelAnimation(opacity);
  }, [opacity, reducedMotion]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <View
      testID="recipe-feed-loading"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Finding more recipes"
      accessibilityState={{ busy: true }}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.photo, styles.skeletonPhoto, { backgroundColor: colors.surfaceAlt }]}>
        <RecipeActivity reducedMotion={reducedMotion} />
        <Text style={[styles.facts, styles.skeletonText, { color: colors.textMuted, fontFamily: fonts.body }]}>
          Finding a few more ideas
        </Text>
      </View>
      <Animated.View testID="recipe-feed-skeleton" style={[styles.compactText, styles.skeletonLines, pulse]}>
        {(["82%", "58%", "40%"] as const).map((width, index) => (
          <View
            key={width}
            style={{
              width,
              height: index < 2 ? 18 : 12,
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceAlt,
            }}
          />
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    boxShadow: "0 4px 20px rgba(27,31,28,0.08)",
  },
  photo: { flex: 1, minHeight: 0, overflow: "hidden" },
  photoFill: { position: "absolute", left: 0, right: 0, top: "50%" },
  text: { padding: spacing.lg, paddingTop: spacing.rowPad, gap: spacing.md },
  compactText: { padding: spacing.md, paddingTop: spacing.listGap, gap: 6 },
  title: { fontSize: fontSize.title, lineHeight: lineHeight.title, letterSpacing: -0.4 },
  compactTitle: { fontSize: fontSize.heading, lineHeight: lineHeight.heading, letterSpacing: -0.2 },
  besideSave: { marginRight: 88 },
  headnote: { fontSize: fontSize.callout, lineHeight: 20 },
  usesUp: { flexDirection: "row", gap: 7 },
  usesUpIcon: { height: lineHeight.callout, justifyContent: "center" },
  usesUpText: { flex: 1, fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  footer: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  facts: { flex: 1, fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  cook: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  cookLabel: { fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  save: { position: "absolute", right: 10, top: 10, zIndex: 2 },
  compactSave: { position: "absolute", right: 3, top: 3, zIndex: 2 },
  skeletonPhoto: { alignItems: "center", justifyContent: "center", gap: spacing.sm },
  skeletonText: { flex: 0 },
  skeletonLines: { height: 142, gap: spacing.listGap },
});
