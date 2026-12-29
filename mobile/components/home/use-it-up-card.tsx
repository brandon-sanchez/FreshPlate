import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import BlockButton from "@/components/block-button";
import FoodPhoto from "@/components/food-photo";
import { HomeRail, SCREEN_INSET } from "@/components/home/home-row";
import type { HomeData } from "@/components/home/home-data";
import { dueSoonSummary } from "@/components/home/food-summary";
import { RecipePressable } from "@/components/recipe-motion";
import { useFoodSubUnits } from "@/hooks/useFoodSubUnits";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, getUrgency, lineHeight, radius, spacing } from "@/constants/theme";
import type { FoodRow } from "@/lib/foodRows";
import { useRecipeRequestStore } from "@/stores/recipeRequest";

const MAX_PHOTO_WIDTH = 400;
const MAX_PHOTO_SHARE_OF_SCREEN_HEIGHT = 0.34;
const PHOTO_SHARE_WITH_NEXT_SHOWING = 0.86;

/** Props for {@link UseItUpCard}. */
export type UseItUpCardProps = {
  /** Home's data; the card shows `kitchen.useSoon`. */
  data: HomeData;
};

/**
 * Returns the size of a food's photo on Home, in points. With more than one
 * food, photos are narrower so the next one shows at the screen edge. The
 * width is at most 400, and a short screen caps the height.
 */
export function useHeroPhotoSize(foodCount: number): { width: number; height: number } {
  const { width, height } = useWindowDimensions();
  const available = width - SCREEN_INSET * 2;
  const share = foodCount > 1 ? PHOTO_SHARE_WITH_NEXT_SHOWING : 1;
  const photoWidth = Math.min(MAX_PHOTO_WIDTH, Math.round(available * share));
  return {
    width: photoWidth,
    height: Math.min(photoWidth, Math.round(height * MAX_PHOTO_SHARE_OF_SCREEN_HEIGHT)),
  };
}

/**
 * Shows the foods to use soon as large photos, soonest first, one swipe each.
 * A photo opens its food page, and its button asks Recipes for something made
 * with that food, which starts a paid generation there. Shows only stored
 * photos and never generates one.
 */
export default function UseItUpCard({ data }: UseItUpCardProps) {
  const subUnits = useFoodSubUnits();
  const { useSoon } = data.kitchen;
  const photoSize = useHeroPhotoSize(useSoon.length);
  return (
    <HomeRail accessibilityLabel="Foods to use soon" snapWidth={photoSize.width}>
      {useSoon.map((food) => (
        <FoodHero
          key={food.key}
          food={food}
          summary={dueSoonSummary(food, subUnits[food.foodId] ?? null)}
          photoSize={photoSize}
        />
      ))}
    </HomeRail>
  );
}

function FoodHero({
  food,
  summary,
  photoSize,
}: {
  food: FoodRow;
  summary: string;
  photoSize: { width: number; height: number };
}) {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const submitRecipeRequest = useRecipeRequestStore((s) => s.submit);
  const days = food.days ?? 0;
  const { level, label } = getUrgency(days);
  const when = days === 0 ? "Use today" : `Use in ${label}`;

  const cookWithFood = () => {
    submitRecipeRequest(`Something with ${food.name}`);
    router.push("/(tabs)/recipes");
  };

  return (
    <View style={[styles.hero, { width: photoSize.width }]}>
      <RecipePressable
        testID={`use-soon-${food.foodId}`}
        onPress={() => router.push(`/food/${food.foodId}`)}
        accessibilityRole="button"
        accessibilityLabel={`${food.name}, ${when}, ${summary}`}
      >
        <FoodPhoto
          foodId={food.foodId}
          size={photoSize.width}
          height={photoSize.height}
          icon={food.category?.icon}
          enabled
          generate={false}
          style={styles.photo}
        />
        <Text
          numberOfLines={2}
          style={[styles.name, { color: colors.text, fontFamily: fonts.display }]}
        >
          {food.name}
        </Text>
        <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.body }]}>
          <Text style={{ color: colors[level], fontFamily: fonts.bodyStrong }}>{when}</Text>
          {` · ${summary}`}
        </Text>
      </RecipePressable>
      <BlockButton label="Cook with this" variant="primary" onPress={cookWithFood} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { justifyContent: "space-between", gap: spacing.md },
  photo: { borderRadius: radius.xl, borderCurve: "continuous" },
  name: {
    marginTop: spacing.md,
    fontSize: fontSize.largeTitle,
    lineHeight: lineHeight.largeTitle,
    letterSpacing: -0.6,
  },
  detail: { marginTop: spacing.xs, fontSize: fontSize.body, lineHeight: lineHeight.body },
});
