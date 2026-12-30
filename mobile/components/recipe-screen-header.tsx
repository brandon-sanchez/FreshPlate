import { useEffect, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ActiveCookBanner from "@/components/active-cook-banner";
import { RecipePressable } from "@/components/recipe-motion";
import { ScreenHeader } from "@/components/ui/screen-header";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { TAB_SPRING } from "@/lib/motion";

/** Which half of the Recipes screen shows. */
export type RecipeTab = "for-you" | "saved";

/** The least width for the title and tabs on one line, in points at the default text size. */
const ONE_LINE_WIDTH = 290;

const TABS: readonly { value: RecipeTab; label: string; spoken: string }[] = [
  { value: "for-you", label: "For you", spoken: "For you recipes" },
  { value: "saved", label: "Saved", spoken: "Saved recipes" },
];

/**
 * The Recipes title with the For you and Saved tabs on its line, below the
 * top safe area, and the Cooking banner during a cook.
 */
export function RecipeScreenHeader({
  tab,
  onTabChange,
  margin,
}: {
  tab: RecipeTab;
  onTabChange: (tab: RecipeTab) => void;
  /** Space left and right, in points. */
  margin: number;
}) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  // With large text the title needs the whole line.
  const oneLine = width / fontScale >= ONE_LINE_WIDTH;
  const tabs = <RecipeTabs tab={tab} onChange={onTabChange} />;
  return (
    <View
      testID="recipes-header"
      style={{
        paddingHorizontal: margin,
        paddingTop: insets.top + spacing.md,
        paddingBottom: spacing.sm,
        gap: spacing.sm,
      }}
    >
      <ScreenHeader title="Recipes" accessory={oneLine && tabs} />
      {!oneLine && <View style={styles.ownLine}>{tabs}</View>}
      <ActiveCookBanner />
    </View>
  );
}

function RecipeTabs({
  tab,
  onChange,
}: {
  tab: RecipeTab;
  onChange: (tab: RecipeTab) => void;
}) {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const index = TABS.findIndex(({ value }) => value === tab);
  const [width, setWidth] = useState(0);
  const at = useSharedValue(index);
  useEffect(() => {
    at.set(reducedMotion ? index : withSpring(index, TAB_SPRING));
  }, [at, index, reducedMotion]);
  const pill = useAnimatedStyle(
    () => ({ transform: [{ translateX: (at.get() * width) / TABS.length }] }),
    [width],
  );
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.tabs, { backgroundColor: colors.surfaceAlt }]}
    >
      <Animated.View pointerEvents="none" style={[styles.pillSlot, pill]}>
        <View style={[styles.pill, { backgroundColor: colors.surface }]} />
      </Animated.View>
      {TABS.map(({ value, label, spoken }) => (
        <RecipePressable
          key={value}
          onPress={() => onChange(value)}
          accessibilityRole="tab"
          accessibilityLabel={spoken}
          aria-selected={tab === value}
          style={styles.tab}
        >
          <Text
            maxFontSizeMultiplier={1.3}
            style={[
              styles.tabText,
              {
                color: tab === value ? colors.accent : colors.text,
                fontFamily: fonts.bodyStrong,
              },
            ]}
          >
            {label}
          </Text>
        </RecipePressable>
      ))}
    </View>
  );
}

/** Says what the recipes on screen were made for, and opens it for changes. */
export function RecipeRequestLine({
  request,
  onChange,
  margin,
}: {
  /** The request in words, such as "Dinner · Italian". */
  request: string;
  onChange: () => void;
  /** Space left and right, in points. */
  margin: number;
}) {
  const { colors, fonts } = useTheme();
  return (
    <RecipePressable
      onPress={onChange}
      accessibilityRole="button"
      accessibilityLabel={`${request}. Change what to cook`}
      testID="recipe-request"
      style={[
        styles.request,
        {
          marginHorizontal: margin,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.requestText, { color: colors.text, fontFamily: fonts.body }]}
      >
        {request}
      </Text>
      <Text style={[styles.change, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
        Change
      </Text>
      <Feather name="chevron-right" size={16} color={colors.accent} />
    </RecipePressable>
  );
}

const styles = StyleSheet.create({
  ownLine: { flexDirection: "row" },
  tabs: { flexDirection: "row", borderRadius: radius.pill },
  tab: {
    minWidth: 80,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: { fontSize: fontSize.label, lineHeight: lineHeight.label },
  pillSlot: { position: "absolute", top: 0, bottom: 0, left: 0, width: "50%", padding: 4 },
  pill: { flex: 1, borderRadius: radius.pill, boxShadow: "0 1px 3px rgba(0,0,0,0.08)" },
  request: {
    minHeight: 44,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  requestText: { flex: 1, fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  change: { fontSize: fontSize.label, lineHeight: lineHeight.label, marginRight: -4 },
});
