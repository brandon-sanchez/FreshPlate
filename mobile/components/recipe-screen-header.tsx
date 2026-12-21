import ActiveCookBanner from "@/components/active-cook-banner";
import { RecipePressable } from "@/components/recipe-motion";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/hooks/useTheme";
import { countAnsweredPreferences, recipeContextLabel } from "@/lib/recipes";
import type { RecipePreferences } from "@/types/recipes";
import { fontSize, radius } from "@/constants/theme";
import { DECORATIVE } from "@/lib/accessibility";

const HEADER_TOP_GAP = 16;

/**
 * Renders the Recipes tab's title and, during a cook, the Cooking banner,
 * below the top safe area.
 */
export function RecipeScreenHeader() {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      testID="recipes-header"
      style={[styles.topBar, { paddingTop: insets.top + HEADER_TOP_GAP }]}
    >
      <Text
        accessibilityRole="header"
        style={[
          styles.screenTitle,
          { color: colors.text, fontFamily: fonts.display },
        ]}
      >
        Recipes
      </Text>
      <ActiveCookBanner style={styles.cookBanner} />
    </View>
  );
}

/**
 * Renders the feed's context line, which counts the ingredients or the
 * preferences that tune the feed, beside a button that opens the session
 * questions.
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
        <Feather name="feather" size={15} color={colors.accent} {...DECORATIVE} />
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
        <Feather name="sliders" size={14} color={colors.accent} />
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
    paddingHorizontal: 24,
    marginBottom: 18,
  },
  screenTitle: {
    fontSize: fontSize.display,
    lineHeight: 39,
    letterSpacing: -0.8,
  },
  cookBanner: { marginTop: 14 },
  contextBar: {
    marginHorizontal: 24,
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
