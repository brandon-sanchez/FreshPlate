import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import type { HomeData } from "@/components/home/home-data";
import { RecipePressable } from "@/components/recipe-motion";
import { fontSize, lineHeight, spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";

/** Props for {@link ExpiredFoodsCard}. */
export type ExpiredFoodsCardProps = {
  /** Home's data; the card counts `kitchen.expired`. */
  data: HomeData;
};

/** Says on one line how many foods have expired, and opens the review of them. */
export default function ExpiredFoodsCard({ data }: ExpiredFoodsCardProps) {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const count = data.kitchen.expired.length;
  const foods = count === 1 ? "1 food" : `${count} foods`;
  const verb = count === 1 ? "has" : "have";
  return (
    <RecipePressable
      onPress={() => router.push("/review-expired")}
      accessibilityRole="link"
      accessibilityLabel={`${foods} ${verb} expired. Review`}
      style={[styles.line, { borderTopColor: colors.border }]}
    >
      <Text style={[styles.summary, { color: colors.text, fontFamily: fonts.body }]}>
        <Text style={{ color: colors.crit, fontFamily: fonts.bodyStrong }}>{foods}</Text>
        {` ${verb} expired`}
      </Text>
      <Text style={[styles.review, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
        Review
      </Text>
    </RecipePressable>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderTopWidth: 1,
  },
  summary: { flex: 1, fontSize: fontSize.body, lineHeight: lineHeight.body },
  review: { fontSize: fontSize.body, lineHeight: lineHeight.body },
});
