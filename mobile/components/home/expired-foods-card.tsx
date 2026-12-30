import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import FoodPhoto from "@/components/food-photo";
import type { HomeData } from "@/components/home/home-data";
import { expiredSummary } from "@/components/home/food-summary";
import { useFoodSubUnits } from "@/hooks/useFoodSubUnits";
import { fontSize, radius } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import type { FoodRow } from "@/lib/foodRows";

const SHOWN_FOODS = 3;

/** Props for {@link ExpiredFoodsCard}. */
export type ExpiredFoodsCardProps = {
  /** Home's data; the card shows `kitchen.expired`. */
  data: HomeData;
};

/**
 * Lists the first few foods with expired batches, each opening its food page,
 * and ends in a link to review every expired batch.
 */
export default function ExpiredFoodsCard({ data }: ExpiredFoodsCardProps) {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const subUnits = useFoodSubUnits();
  const { expired } = data.kitchen;
  const expiredBatches = expired.reduce((sum, food) => sum + food.expiredLots, 0);
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 4,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      {expired.slice(0, SHOWN_FOODS).map((food) => (
        <ExpiredFoodLine
          key={food.key}
          food={food}
          summary={expiredSummary(food, subUnits[food.foodId] ?? null)}
          onPress={() => router.push(`/food/${food.foodId}`)}
        />
      ))}
      <Pressable
        onPress={() => router.push("/review-expired")}
        accessibilityRole="link"
        style={{ paddingTop: 13, paddingBottom: 10 }}
      >
        <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.body, color: colors.accent }}>
          Review all {expiredBatches}
        </Text>
      </Pressable>
    </View>
  );
}

function ExpiredFoodLine({
  food,
  summary,
  onPress,
}: {
  food: FoodRow;
  summary: string;
  onPress: () => void;
}) {
  const { colors, fonts } = useTheme();
  const status = food.urgency === "expired" ? "Expired" : `${food.expiredLots} expired`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${food.name}, ${summary}, ${status}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <FoodPhoto
        foodId={food.foodId}
        size={40}
        icon={food.category?.icon}
        enabled
        generate={false}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.body, color: colors.text }}>
          {food.name}
        </Text>
        <Text
          numberOfLines={1}
          style={{ fontFamily: fonts.body, fontSize: fontSize.label, color: colors.textMuted, marginTop: 2 }}
        >
          {summary}
        </Text>
      </View>
      <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.label, color: colors.crit }}>{status}</Text>
    </Pressable>
  );
}
