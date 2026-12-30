import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import * as Haptics from "expo-haptics";
import Feather from "@expo/vector-icons/Feather";
import { RecipeActivity, RecipePressable } from "@/components/recipe-motion";
import RecipePhoto from "@/components/recipe-photo";
import { recipeSpring } from "@/constants/motion";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { fingerDown, fingerMoved, fingerReleased, type FingerSpeed } from "@/lib/finger-speed";
import { rubberBand } from "@/lib/recipe-stack-layout";
import type { SteerDirection } from "@/lib/recipe-steering";
import type { RecipeSuggestion } from "@/types/recipes";

const HANDLE_HEIGHT = 20;
const BUTTON_HEIGHT = 44;
/** The most a button's label grows with the text size setting. */
const LABEL_SCALE = 1.2;
const PADDING = 10;
const PHOTO = 52;
const PHOTO_GAP = 10;
const RING = 3;
const PHOTO_STRIDE = PHOTO + PHOTO_GAP;
// The grabber's touch target reaches above the bar, into the gap under the
// cards, so it is 44 points tall without pushing the buttons down.
const HANDLE_REACH = 24;

/** The bar's height with the photos hidden, in points. */
export const STEER_BAR_CLOSED = HANDLE_HEIGHT + BUTTON_HEIGHT + PADDING;
/** How much taller the bar gets when the photos show, in points. */
export const STEER_BAR_REVEAL = PHOTO + PADDING + RING;
/** Space kept between the bar and the tab bar, in points. */
export const STEER_BAR_GAP = 10;

// How far ahead of the finger a release looks to pick open or closed, in
// seconds of travel at its last speed.
const RELEASE_LOOKAHEAD = 0.15;

/** What the stack ends with, shown as the last square in the row of photos. */
export type SteerBarTail = "loading" | "error" | "end";

type RecipeSteerBarProps = {
  /** The recipes in the stack, front to back. */
  recipes: RecipeSuggestion[];
  /** What comes after the recipes, or `null` when nothing does. */
  tail: SteerBarTail | null;
  /** The front card's index, or `recipes.length` for the tail. */
  activeIndex: number;
  /** The stack's position in cards, which the ring follows. */
  position: SharedValue<number>;
  /** 0 with the photos hidden, 1 with them showing. The cards read it too. */
  openness: SharedValue<number>;
  /** Whether the bar rests open. */
  open: boolean;
  /** Called when the bar settles on open or closed. */
  onOpenChange: (open: boolean) => void;
  /** Moves the stack to a photo's card. */
  onSelect: (index: number) => void;
  /** Called by "More like this" and "Less like this" with the front card. */
  onSteer: (direction: SteerDirection, recipe: RecipeSuggestion) => void;
  /** Recipes the cook asked for more of. */
  likedIds: ReadonlySet<string>;
  /** Recipes whose photo may be requested; a first request may cost money. */
  photoIds: ReadonlySet<string>;
  reducedMotion: boolean;
  /** Distance from the bottom of the screen, in points. */
  bottom: number;
};

/**
 * The bar under the recipe cards. Closed, it holds "Less like this" and "More
 * like this". Open, it also shows a photo of every recipe in the stack, and a
 * tap on one brings that card to the front.
 *
 * The bar follows a vertical drag anywhere on it, can be caught while it
 * moves, and settles on whichever side the finger was heading for. A tap on
 * the grabber switches sides.
 */
export default function RecipeSteerBar({
  recipes,
  tail,
  activeIndex,
  position,
  openness,
  open,
  onOpenChange,
  onSelect,
  onSteer,
  likedIds,
  photoIds,
  reducedMotion,
  bottom,
}: RecipeSteerBarProps) {
  const { colors } = useTheme();
  const active = recipes[activeIndex] ?? null;

  const settle = (next: boolean) => {
    openness.set(
      reducedMotion ? Number(next) : withSpring(Number(next), recipeSpring.bar),
    );
    onOpenChange(next);
  };

  const start = useSharedValue(0);
  const finger = useSharedValue<FingerSpeed>({ point: 0, time: 0, speed: 0 });
  const pan = Gesture.Pan()
    .withTestId("recipe-bar-pan")
    .activeOffsetY([-6, 6])
    .failOffsetX([-14, 14])
    .onStart(() => {
      cancelAnimation(openness);
      start.set(openness.get());
      finger.set(fingerDown());
    })
    .onUpdate(({ translationY }) => {
      finger.set(fingerMoved(finger.get(), translationY));
      openness.set(
        rubberBand(start.get() - translationY / STEER_BAR_REVEAL, 0, 1, 0.12),
      );
    })
    .onFinalize((_event, success) => {
      const velocity = success ? -fingerReleased(finger.get()) / STEER_BAR_REVEAL : 0;
      const heading = openness.get() + velocity * RELEASE_LOOKAHEAD;
      const next = heading > 0.5;
      openness.set(
        reducedMotion
          ? Number(next)
          : withSpring(Number(next), { ...recipeSpring.bar, velocity }),
      );
      if (next !== open) scheduleOnRN(settledHaptic);
      scheduleOnRN(onOpenChange, next);
    });

  const barStyle = useAnimatedStyle(() => ({
    height: STEER_BAR_CLOSED + openness.get() * STEER_BAR_REVEAL,
  }));
  const photosStyle = useAnimatedStyle(() => ({
    opacity: interpolate(openness.get(), [0.1, 0.7], [0, 1], "clamp"),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        testID="recipe-steer-bar"
        style={[
          styles.bar,
          {
            bottom,
            backgroundColor: colors.accentSoft,
            borderColor: colors.accent + "33",
          },
          barStyle,
        ]}
      >
        <View style={styles.clip}>
          <View style={styles.buttons}>
            <SteerButton
              direction="less"
              recipe={active}
              selected={false}
              onSteer={onSteer}
            />
            <SteerButton
              direction="more"
              recipe={active}
              selected={active !== null && likedIds.has(active.recipe_id)}
              onSteer={onSteer}
            />
          </View>
          <Animated.View
            testID="recipe-bar-photos"
            pointerEvents={open ? "auto" : "none"}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}
            aria-hidden={!open}
            style={[styles.photos, photosStyle]}
          >
            <PhotoRow
              recipes={recipes}
              tail={tail}
              activeIndex={activeIndex}
              position={position}
              onSelect={onSelect}
              photoIds={photoIds}
              focusable={open}
              reducedMotion={reducedMotion}
            />
          </Animated.View>
        </View>
        <RecipePressable
          testID="recipe-bar-toggle"
          onPress={() => settle(!open)}
          accessibilityRole="button"
          accessibilityLabel={open ? "Hide recipe photos" : "Show recipe photos"}
          aria-expanded={open}
          style={styles.handle}
        >
          <Grabber openness={openness} />
        </RecipePressable>
      </Animated.View>
    </GestureDetector>
  );
}

function settledHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** Points up while the bar is closed, down while it is open, and lies flat in between. */
function Grabber({ openness }: { openness: SharedValue<number> }) {
  const { colors } = useTheme();
  const left = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(openness.get(), [0, 1], [-16, 16], "clamp")}deg` }],
  }));
  const right = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(openness.get(), [0, 1], [16, -16], "clamp")}deg` }],
  }));
  const half = [styles.grabberHalf, { backgroundColor: colors.accent }];
  return (
    <View style={styles.grabber}>
      <Animated.View style={[half, left]} />
      <Animated.View style={[half, styles.grabberRight, right]} />
    </View>
  );
}

function SteerButton({
  direction,
  recipe,
  selected,
  onSteer,
}: {
  direction: SteerDirection;
  recipe: RecipeSuggestion | null;
  selected: boolean;
  onSteer: (direction: SteerDirection, recipe: RecipeSuggestion) => void;
}) {
  const { colors, fonts } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const label = direction === "less" ? "Less like this" : "More like this";
  // Large text on a narrow phone leaves room for one word.
  const short = width / Math.min(fontScale, LABEL_SCALE) < 300;
  const ink = selected ? colors.accentInk : colors.text;
  return (
    <RecipePressable
      onPress={() => recipe && onSteer(direction, recipe)}
      disabled={recipe === null}
      accessibilityRole="button"
      accessibilityLabel={recipe ? `${label}: ${recipe.title}` : label}
      aria-disabled={recipe === null}
      aria-selected={selected}
      testID={`recipe-${direction}-like-this`}
      style={[
        styles.button,
        {
          backgroundColor: selected ? colors.accent : colors.surface,
          opacity: recipe ? 1 : 0.45,
        },
      ]}
    >
      <Feather
        name={direction === "less" ? "thumbs-down" : "thumbs-up"}
        size={16}
        color={selected ? colors.accentInk : colors.accent}
      />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={LABEL_SCALE}
        style={[styles.buttonLabel, { color: ink, fontFamily: fonts.bodyStrong }]}
      >
        {short ? label.split(" ")[0] : label}
      </Text>
    </RecipePressable>
  );
}

function PhotoRow({
  recipes,
  tail,
  activeIndex,
  position,
  onSelect,
  photoIds,
  focusable,
  reducedMotion,
}: {
  recipes: RecipeSuggestion[];
  tail: SteerBarTail | null;
  activeIndex: number;
  position: SharedValue<number>;
  onSelect: (index: number) => void;
  photoIds: ReadonlySet<string>;
  focusable: boolean;
  reducedMotion: boolean;
}) {
  const { colors } = useTheme();
  const scroll = useRef<ScrollView>(null);
  const width = useRef(0);
  const centerActive = useCallback(
    (animated: boolean) => {
      if (width.current === 0) return;
      const center = PADDING + RING + activeIndex * PHOTO_STRIDE + PHOTO / 2;
      scroll.current?.scrollTo({ x: Math.max(0, center - width.current / 2), animated });
    },
    [activeIndex],
  );
  useEffect(() => centerActive(!reducedMotion), [centerActive, reducedMotion]);
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * PHOTO_STRIDE }],
  }));
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(event) => {
        const first = width.current === 0;
        width.current = event.nativeEvent.layout.width;
        if (first) centerActive(false);
      }}
      contentContainerStyle={styles.photoRow}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { borderColor: colors.accent }, ringStyle]}
      />
      {recipes.map((recipe, index) => (
        <PhotoButton
          key={recipe.recipe_id}
          label={`${recipe.title}, recipe ${index + 1} of ${recipes.length}`}
          selected={index === activeIndex}
          focusable={focusable}
          onPress={() => onSelect(index)}
          testID={`recipe-bar-photo-${recipe.recipe_id}`}
        >
          <RecipePhoto
            recipeId={recipe.recipe_id}
            title={recipe.title}
            variant="strip"
            enabled={photoIds.has(recipe.recipe_id)}
            style={[
              styles.photo,
              { backgroundColor: colors.surface, borderColor: colors.photoOutline },
            ]}
          />
        </PhotoButton>
      ))}
      {tail && (
        <PhotoButton
          label={TAIL_LABEL[tail]}
          selected={activeIndex === recipes.length}
          focusable={focusable}
          onPress={() => onSelect(recipes.length)}
          testID="recipe-bar-tail"
        >
          <View style={[styles.photo, styles.tail, { backgroundColor: colors.surface }]}>
            {tail === "loading" ? (
              <RecipeActivity reducedMotion={reducedMotion} />
            ) : (
              <Feather
                name={tail === "error" ? "cloud-off" : "check"}
                size={18}
                color={tail === "error" ? colors.crit : colors.accent}
              />
            )}
          </View>
        </PhotoButton>
      )}
    </ScrollView>
  );
}

const TAIL_LABEL: Readonly<Record<SteerBarTail, string>> = {
  loading: "More recipes on the way",
  error: "More recipes didn't load",
  end: "End of these recipes",
};

function PhotoButton({
  label,
  selected,
  focusable,
  onPress,
  testID,
  children,
}: {
  label: string;
  selected: boolean;
  focusable: boolean;
  onPress: () => void;
  testID: string;
  children: ReactNode;
}) {
  return (
    <RecipePressable
      onPress={onPress}
      tabIndex={focusable ? 0 : -1}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-selected={selected}
      testID={testID}
    >
      {children}
    </RecipePressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 16,
    right: 16,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: 1,
    boxShadow: "0 4px 16px rgba(27,31,28,0.08)",
  },
  clip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  handle: {
    position: "absolute",
    alignSelf: "center",
    top: -HANDLE_REACH,
    width: 120,
    height: HANDLE_REACH + HANDLE_HEIGHT,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 7,
  },
  grabber: { flexDirection: "row", width: 34, height: 6, alignItems: "center" },
  grabberHalf: { width: 18.5, height: 4, borderRadius: radius.pill },
  grabberRight: { marginLeft: -3 },
  buttons: {
    position: "absolute",
    top: HANDLE_HEIGHT - 1,
    left: PADDING,
    right: PADDING,
    height: BUTTON_HEIGHT,
    flexDirection: "row",
    gap: spacing.sm,
  },
  button: {
    flex: 1,
    height: BUTTON_HEIGHT,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  buttonLabel: { fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  photos: {
    position: "absolute",
    top: STEER_BAR_CLOSED - 1 - RING,
    left: 0,
    right: 0,
    height: PHOTO + RING * 2 + 2,
  },
  photoRow: {
    paddingHorizontal: PADDING + RING,
    paddingTop: RING + 1,
    gap: PHOTO_GAP,
  },
  photo: { width: PHOTO, height: PHOTO, borderRadius: radius.md, borderCurve: "continuous" },
  tail: { alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    top: 1,
    left: PADDING,
    width: PHOTO + RING * 2,
    height: PHOTO + RING * 2,
    borderRadius: radius.md + RING,
    borderCurve: "continuous",
    borderWidth: 2,
  },
});
