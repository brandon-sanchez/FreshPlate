import { Feather, SlidersVertical } from "lucide-react-native";
import ActiveCookBanner from "@/components/active-cook-banner";
import { RecipePressable } from "@/components/recipe-motion";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/hooks/useTheme";
import { countAnsweredPreferences, recipeContextLabel } from "@/lib/recipes";
import type { RecipePreferences } from "@/types/recipes";
import { ScreenHeader } from "@/components/ui/screen-header";
import { fontSize, radius, spacing } from "@/constants/theme";

const HEADER_TOP_GAP = 16;

/**
 * Renders the Recipes tab's title and, during a cook, the Cooking banner,
 * below the top safe area.
 */
export function RecipeScreenHeader() {
  const insets = useSafeAreaInsets();

  return (
    <View
      testID="recipes-header"
      style={[styles.topBar, { paddingTop: insets.top + HEADER_TOP_GAP }]}
    >
      <ScreenHeader title="Recipes" />
      <ActiveCookBanner style={styles.cookBanner} />
    </View>
  );
}

/**
 * Shows the Recipes context line and a button that opens the preference
 * questions, labeled "Edit answers" once any are answered. Stacks vertically
 * at large text sizes.
 */
export function RecipeContextBar({
  itemCount,
  preferences,
  onAsk,
}: {
  /** How many usable foods the feed draws on. */
  itemCount: number;
  /** The session answers; any answer turns the button into Edit answers. */
  preferences: RecipePreferences;
  /** Opens the session questions. */
  onAsk: () => void;
}) {
  const { colors, fonts } = useTheme();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale > 1.2;
  const askLabel =
    countAnsweredPreferences(preferences) > 0 ? "Edit answers" : "Ask me questions";

  return (
    <View
      style={[
        styles.contextBar,
        largeText && styles.stackedContextBar,
        { borderColor: colors.border },
      ]}
    >
      <View
        style={[styles.contextCopy, largeText && styles.stackedContextCopy]}
      >
        <Feather size={15} color={colors.accent} />
        <Text
          key={fontScale}
          style={[
            styles.contextText,
            { color: colors.textMuted, fontFamily: fonts.body },
          ]}
        >
          {recipeContextLabel(itemCount, preferences)}
        </Text>
      </View>
      <RecipePressable
        onPress={onAsk}
        accessibilityRole="button"
        accessibilityLabel={askLabel}
        style={[
          styles.askButton,
          largeText && styles.stackedAskButton,
          { backgroundColor: colors.surfaceAlt },
        ]}
      >
        <SlidersVertical size={14} color={colors.accent} />
        <Text
          key={fontScale}
          style={[
            styles.askButtonText,
            { color: colors.accent, fontFamily: fonts.bodyStrong },
          ]}
        >
          {askLabel}
        </Text>
      </RecipePressable>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingHorizontal: spacing.lg,
    marginBottom: 18,
  },
  cookBanner: { marginTop: 14 },
  contextBar: {
    marginHorizontal: spacing.lg,
    minHeight: 54,
    paddingBottom: 16,
    borderBottomWidth: 1,
    marginBottom: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  contextCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  contextText: {
    fontSize: fontSize.caption,
    lineHeight: 18,
    flexShrink: 1,
  },
  stackedContextBar: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 12,
  },
  stackedContextCopy: {
    flex: 0,
  },
  askButton: {
    minHeight: 44,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: "100%",
  },
  stackedAskButton: {
    alignSelf: "flex-start",
  },
  askButtonText: {
    fontSize: fontSize.caption,
    lineHeight: 18,
    flexShrink: 1,
  },
});
