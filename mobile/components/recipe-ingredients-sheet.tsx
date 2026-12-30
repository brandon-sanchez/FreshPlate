import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import Feather from "@expo/vector-icons/Feather";
import FoodPhoto from "@/components/food-photo";
import { UsesUp } from "@/components/recipe-card";
import { RecipePressable } from "@/components/recipe-motion";
import RecipePhoto from "@/components/recipe-photo";
import { recipeStatsLabel } from "@/components/recipe-stats";
import RecipeSteps from "@/components/recipe-steps";
import { recipeSpring } from "@/constants/motion";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useIsActiveCook } from "@/hooks/useActiveCook";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { fingerDown, fingerMoved, fingerReleased, type FingerSpeed } from "@/lib/finger-speed";
import { REDUCED_FADE_MS } from "@/lib/motion";
import { formatIngredientAmount, recipeFacts } from "@/lib/recipe-format";
import { rubberBand } from "@/lib/recipe-stack-layout";
import { isKitchenBasic } from "@/lib/recipes";
import type { RecipeSuggestion } from "@/types/recipes";

/** A drag up this far, in points, opens the full recipe. */
const OPEN_DISTANCE = 48;
/** A drag down over this share of the sheet closes it. */
const CLOSE_SHARE = 0.35;
/** A flick this fast, in points per second, counts whatever its distance. */
const FLICK_SPEED = 400;
/** How far the sheet gives when it is dragged up, in points. */
const UP_GIVE = 90;
/** Sheet below the screen's edge, so dragging up shows no gap, in points. */
const OVERHANG = 120;

/** Under this screen height, in points, the photo and title are smaller. */
const SHORT_SCREEN = 700;
/** A title over this many characters is set smaller. */
const LONG_TITLE = 60;

/** How the sheet leaves when nothing pushed it: fast at first, like the tap that sent it. */
const LEAVE = { duration: 220, easing: Easing.bezier(0.32, 0.72, 0, 1) } as const;

/** How long the full recipe takes to cover the sheet, in milliseconds. */
const COVERED_MS = 450;

type Leaving = "down" | "up";

type RecipeIngredientsSheetProps = {
  /** The recipe to preview; `null` hides the sheet. */
  recipe: RecipeSuggestion | null;
  /** Called once the sheet has left the screen, before what the user chose on it. */
  onClose: () => void;
  /** Opens the full recipe, from its button or a drag up. */
  onOpenDetail?: (recipe: RecipeSuggestion) => void;
  /**
   * Called by the primary button once the sheet has left: "Cook this" to start
   * a cook of `recipe`, or "Continue cooking" when `recipe` is already the
   * active cook.
   */
  onCook: (recipe: RecipeSuggestion) => void;
};

/**
 * A bottom sheet that previews a recipe: its photo, title, time and servings, then its
 * ingredients and steps, in the order the full recipe shows them. The photo is
 * its handle: the sheet follows a drag down until it closes, and a drag up
 * opens the full recipe. A finger can catch it at any point.
 */
export default function RecipeIngredientsSheet({
  recipe,
  onClose,
  onOpenDetail,
  onCook,
}: RecipeIngredientsSheetProps) {
  // iOS drops a screen that is presented while this one is still going away,
  // so what the user chose waits for `onDismiss`. No other platform sends it.
  const afterDismiss = useRef<(() => void) | undefined>(undefined);
  const leave = (then?: () => void) => {
    onClose();
    if (Platform.OS === "ios") afterDismiss.current = then;
    else then?.();
  };
  // The way out belongs to the sheet inside, which animates it.
  const requestClose = useRef<() => void>(onClose);
  return (
    <Modal
      visible={recipe !== null}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => requestClose.current()}
      onDismiss={() => {
        const then = afterDismiss.current;
        afterDismiss.current = undefined;
        then?.();
      }}
    >
      {recipe && (
        <GestureHandlerRootView style={styles.fill}>
          <PreviewSheet
            key={recipe.recipe_id}
            recipe={recipe}
            requestClose={requestClose}
            onLeft={leave}
            onOpenDetail={onOpenDetail && (() => onOpenDetail(recipe))}
            onCook={() => onCook(recipe)}
          />
        </GestureHandlerRootView>
      )}
    </Modal>
  );
}

function PreviewSheet({
  recipe,
  requestClose,
  onLeft,
  onOpenDetail,
  onCook,
}: {
  recipe: RecipeSuggestion;
  requestClose: RefObject<() => void>;
  onLeft: (then?: () => void) => void;
  onOpenDetail?: () => void;
  onCook: () => void;
}) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const short = window.height < SHORT_SCREEN;
  const reducedMotion = useReducedMotion();
  const cooking = useIsActiveCook(recipe.recipe_id);
  const [open, setOpen] = useState(false);
  // The sheet's height, and how far it is below its open place, in points.
  const full = useSharedValue(0);
  const y = useSharedValue(window.height);
  const shown = useSharedValue(0);
  const chosen = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    if (reducedMotion) {
      y.set(0);
      shown.set(withTiming(1, { duration: REDUCED_FADE_MS }));
      return;
    }
    shown.set(1);
    y.set(full.get());
    y.set(withSpring(0, recipeSpring.sheet));
    // The sheet comes up once. A later change of height must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const left = useCallback(() => {
    const then = chosen.current;
    chosen.current = undefined;
    onLeft(then);
  }, [onLeft]);
  const leave = (to: Leaving, then?: () => void) => {
    // Closing twice must not lose what the first tap chose.
    chosen.current = then ?? chosen.current;
    const done = (finished?: boolean) => {
      "worklet";
      if (finished) scheduleOnRN(left);
    };
    if (reducedMotion || to === "up") {
      if (!reducedMotion) {
        y.set(withTiming(-UP_GIVE, LEAVE));
      }
      shown.set(withTiming(0, reducedMotion ? { duration: REDUCED_FADE_MS } : LEAVE, done));
    } else {
      y.set(withTiming(full.get(), LEAVE, done));
    }
  };
  const stay = () => {
    chosen.current = undefined;
  };
  const covered = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(covered.current), []);
  const openFull = () => {
    if (Platform.OS === "ios" || !onOpenDetail) {
      leave("up", onOpenDetail);
      return;
    }
    // The full recipe slides over this sheet, which goes away unseen.
    onOpenDetail();
    clearTimeout(covered.current);
    covered.current = setTimeout(() => onLeft(), COVERED_MS);
  };
  useEffect(() => {
    requestClose.current = () => leave("down");
  });

  const start = useSharedValue(0);
  const finger = useSharedValue<FingerSpeed>({ point: 0, time: 0, speed: 0 });
  const canOpenFull = onOpenDetail !== undefined;
  const dragged = (to: Leaving) => (to === "up" ? openFull() : leave(to));
  const settle = (at: number, speed: number) => {
    "worklet";
    if (canOpenFull && speed < FLICK_SPEED && at < 0 && (at < -OPEN_DISTANCE || speed < -FLICK_SPEED)) {
      scheduleOnRN(dragged, "up");
      return;
    }
    const down =
      at > 0 && speed > -FLICK_SPEED && (at > full.get() * CLOSE_SHARE || speed > FLICK_SPEED);
    if (!down) scheduleOnRN(stay);
    if (reducedMotion) {
      if (down) scheduleOnRN(dragged, "down");
      else y.set(withTiming(0, { duration: REDUCED_FADE_MS }));
      return;
    }
    // Both ways keep the finger's speed.
    y.set(
      down
        ? withSpring(
            full.get(),
            { ...recipeSpring.sheet, velocity: speed, overshootClamping: true },
            (finished) => {
              if (finished) scheduleOnRN(left);
            },
          )
        : withSpring(0, { ...recipeSpring.sheet, velocity: speed }),
    );
  };
  const pan = Gesture.Pan()
    .withTestId("recipe-preview-pan")
    .activeOffsetY([-8, 8])
    .onBegin(() => {
      finger.set(fingerDown());
      // A touch stops the sheet wherever it is, even on its way out.
      start.set(y.get());
      y.set(y.get());
      shown.set(1);
    })
    .onUpdate(({ translationY }) => {
      finger.set(fingerMoved(finger.get(), translationY));
      y.set(rubberBand(start.get() + translationY, 0, full.get(), UP_GIVE));
    })
    .onFinalize(({ translationY }, success) => {
      if (success) settle(start.get() + translationY, fingerReleased(finger.get()));
      // A touch that never became a drag, or that the system took over.
      else if (y.get() !== 0) settle(Math.max(0, y.get()), 0);
    });

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: y.get() }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity:
      shown.get() * (full.get() > 0 ? 1 - Math.min(1, Math.max(0, y.get() / full.get())) : 0),
  }));

  const heading = [styles.heading, { color: colors.text, fontFamily: fonts.display }];
  return (
    <View style={styles.screen}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} />
      <Pressable
        tabIndex={-1}
        accessibilityRole="button"
        accessibilityLabel="Close preview"
        onPress={() => leave("down")}
        style={styles.fill}
      />
      <Animated.View
        accessibilityViewIsModal
        testID="recipe-preview-sheet"
        onLayout={(event) => {
          full.set(event.nativeEvent.layout.height - OVERHANG);
          setOpen(true);
        }}
        style={[
          styles.sheet,
          { maxHeight: window.height * 0.86 + OVERHANG, backgroundColor: colors.surface },
          sheetStyle,
        ]}
      >
        <GestureDetector gesture={pan}>
          <View testID="recipe-preview-drag-handle">
            <RecipePhoto
              recipeId={recipe.recipe_id}
              title={recipe.title}
              variant="sheet"
              style={{ height: short ? 128 : 200 }}
            />
            <View pointerEvents="none" style={styles.grabberSlot}>
              <View style={[styles.grabber, { backgroundColor: colors.surface }]} />
            </View>
          </View>
        </GestureDetector>
        <RecipePressable
          onPress={() => leave("down")}
          accessibilityRole="button"
          accessibilityLabel="Close preview"
          testID="recipe-ingredients-close"
          style={[styles.close, { backgroundColor: colors.surface }]}
        >
          <Feather name="x" size={20} color={colors.text} />
        </RecipePressable>
        <ScrollView
          testID="recipe-ingredients-list"
          style={styles.list}
          contentContainerStyle={styles.content}
        >
          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              (short || recipe.title.length > LONG_TITLE) && styles.smallTitle,
              { color: colors.text, fontFamily: fonts.display },
            ]}
          >
            {recipe.title}
          </Text>
          {recipe.saves_expiring.length > 0 && (
            <View style={styles.usesUp}>
              <UsesUp recipe={recipe} lines={3} />
            </View>
          )}
          <Text
            testID="recipe-preview-facts"
            accessibilityLabel={recipeStatsLabel(recipe)}
            style={[styles.facts, { color: colors.textMuted, fontFamily: fonts.body }]}
          >
            {recipeFacts(recipe)}
          </Text>
          <Text accessibilityRole="header" style={heading}>
            Ingredients
          </Text>
          {recipe.ingredients.map((ingredient, index) => (
            <View
              key={`${ingredient.name}-${index}`}
              style={[
                styles.ingredient,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth },
                { borderColor: colors.border },
              ]}
            >
              <FoodPhoto foodId={ingredient.inventory_item_id} size={36} enabled />
              <View style={styles.ingredientName}>
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
                  {ingredient.name}
                </Text>
                {isKitchenBasic(ingredient) && (
                  <Text style={[styles.basic, { color: colors.textMuted, fontFamily: fonts.body }]}>
                    Kitchen basic
                  </Text>
                )}
              </View>
              <Text style={[styles.amount, { color: colors.text, fontFamily: fonts.body }]}>
                {formatIngredientAmount(ingredient)}
              </Text>
            </View>
          ))}
          <Text accessibilityRole="header" style={heading}>
            Steps
          </Text>
          <RecipeSteps steps={recipe.steps} />
        </ScrollView>
        <View
          style={[
            styles.footer,
            {
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, spacing.md) + OVERHANG,
            },
          ]}
        >
          {onOpenDetail && (
            <RecipePressable
              onPress={openFull}
              accessibilityRole="button"
              accessibilityLabel={`Full recipe for ${recipe.title}`}
              testID="recipe-preview-full"
              style={[styles.button, { backgroundColor: colors.surfaceAlt }]}
            >
              <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
                Full recipe
              </Text>
            </RecipePressable>
          )}
          <RecipePressable
            onPress={() => leave("down", onCook)}
            accessibilityRole="button"
            accessibilityLabel={
              cooking ? `Continue cooking ${recipe.title}` : `Cook ${recipe.title}`
            }
            testID="recipe-preview-cook"
            style={[styles.button, styles.cook, { backgroundColor: colors.accent }]}
          >
            <Text
              style={[styles.buttonText, { color: colors.accentInk, fontFamily: fonts.bodyStrong }]}
            >
              {cooking ? "Continue cooking" : "Cook this"}
            </Text>
          </RecipePressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, overflow: "hidden" },
  scrim: { backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    marginBottom: -OVERHANG,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  grabberSlot: { position: "absolute", top: spacing.sm, left: 0, right: 0, alignItems: "center" },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: radius.pill,
    boxShadow: "0 0 4px rgba(0,0,0,0.35)",
  },
  close: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { flexShrink: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  title: {
    fontSize: fontSize.largeTitle,
    lineHeight: lineHeight.largeTitle,
    letterSpacing: -0.5,
  },
  smallTitle: { fontSize: fontSize.title, lineHeight: lineHeight.title },
  usesUp: { marginTop: spacing.sm },
  facts: { marginTop: spacing.sm, fontSize: fontSize.body, lineHeight: lineHeight.body },
  heading: {
    fontSize: fontSize.heading,
    lineHeight: lineHeight.heading,
    letterSpacing: -0.2,
    marginTop: spacing.xl,
    marginBottom: spacing.xs,
  },
  ingredient: {
    minHeight: 56,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    flexDirection: "row",
    alignItems: "center",
  },
  ingredientName: { flex: 1 },
  name: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  basic: { fontSize: fontSize.caption, lineHeight: lineHeight.caption },
  amount: {
    maxWidth: "45%",
    fontSize: fontSize.callout,
    lineHeight: lineHeight.callout,
    textAlign: "right",
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    flexGrow: 1,
  },
  cook: { flexGrow: 2 },
  buttonText: { fontSize: fontSize.body, lineHeight: lineHeight.body },
});
