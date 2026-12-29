import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import FoodPhoto from "@/components/food-photo";
import { HomeRail } from "@/components/home/home-row";
import type { HomeData } from "@/components/home/home-data";
import { dueSoonSummary } from "@/components/home/food-summary";
import { useFoodSubUnits } from "@/hooks/useFoodSubUnits";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, getUrgency, radius } from "@/constants/theme";
import type { FoodRow } from "@/lib/foodRows";

const TILE_WIDTH = 148;
const TILE_PADDING = 10;
const PHOTO_SIZE = TILE_WIDTH - TILE_PADDING * 2;

/** Props for {@link UseItUpCard}. */
export type UseItUpCardProps = {
  /** Home's data; the card shows `kitchen.useSoon`. */
  data: HomeData;
};

/**
 * Scrolls the foods to use soon sideways as photo tiles, soonest first. Each
 * tile opens its food page. Tiles show only stored photos and never start
 * a generation.
 */
export default function UseItUpCard({ data }: UseItUpCardProps) {
  const subUnits = useFoodSubUnits();
  return (
    <HomeRail accessibilityLabel="Foods to use soon">
      {data.kitchen.useSoon.map((food) => (
        <FoodTile
          key={food.key}
          food={food}
          summary={dueSoonSummary(food, subUnits[food.foodId] ?? null)}
        />
      ))}
    </HomeRail>
  );
}

function FoodTile({ food, summary }: { food: FoodRow; summary: string }) {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const days = food.days ?? 0;
  const tone = days === 0 ? colors.crit : colors.warn;
  const when = getUrgency(days).label;
  return (
    <Pressable
      testID={`use-soon-${food.foodId}`}
      onPress={() => router.push(`/food/${food.foodId}`)}
      accessibilityRole="button"
      accessibilityLabel={`${food.name}, ${summary}, ${days === 0 ? "expires today" : `expires in ${when}`}`}
      style={{
        width: TILE_WIDTH,
        padding: TILE_PADDING,
        paddingBottom: 13,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <FoodPhoto
        foodId={food.foodId}
        size={PHOTO_SIZE}
        icon={food.category?.icon}
        enabled
        generate={false}
      />
      <Text
        numberOfLines={1}
        style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.body, color: colors.text, marginTop: 10 }}
      >
        {food.name}
      </Text>
      <Text
        numberOfLines={1}
        style={{ fontFamily: fonts.body, fontSize: fontSize.caption, color: colors.textMuted, marginTop: 3 }}
      >
        {summary}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 9 }}>
        <View style={{ flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: tone }} />
        <Text
          style={{
            fontFamily: fonts.bodyStrong,
            fontSize: fontSize.caption,
            letterSpacing: 0.8,
            textTransform: "uppercase",
            color: tone,
          }}
        >
          {when}
        </Text>
      </View>
    </Pressable>
  );
}
