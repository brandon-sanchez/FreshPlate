import { memo } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, radius } from "@/constants/theme";

type InventoryListHeaderProps = {
  /** How many foods the household has. */
  itemCount: number;
  /** How many foods have an expired batch. */
  expiredCount: number;
  /** Opens Review expired, from the subtitle while anything has expired. */
  onReview: () => void;
  /** The search text the field starts with when it mounts. */
  initialQuery: string;
  /** Called with the search text as it changes. */
  onQueryChange: (text: string) => void;
};

/**
 * The top of the inventory list, above the pinned controls: a count of foods
 * and expired foods that links to Review expired, and the search bar.
 */
export const InventoryListHeader = memo(function InventoryListHeader({
  itemCount,
  expiredCount,
  onReview,
  initialQuery,
  onQueryChange,
}: InventoryListHeaderProps) {
  const { colors, fonts } = useTheme();
  const count = (
    <Text style={{ fontFamily: fonts.body, fontSize: fontSize.label, color: colors.textMuted }}>
      {`${itemCount} item${itemCount === 1 ? "" : "s"} · `}
      <Text style={expiredCount > 0 ? { color: colors.crit } : undefined}>
        {`${expiredCount} expired`}
      </Text>
    </Text>
  );
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
      {expiredCount > 0 ? (
        <Pressable
          onPress={onReview}
          hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
          accessibilityRole="link"
          accessibilityLabel={`${expiredCount} expired. Review expired batches`}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 5,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          {count}
          <FontAwesome name="angle-right" size={13} color={colors.crit} />
        </Pressable>
      ) : (
        count
      )}
      <SearchField initialValue={initialQuery} onChange={onQueryChange} />
    </View>
  );
});

/**
 * The search bar. It leaves its text uncontrolled because a `value` prop forces
 * the native text to match it, so a slow list render would write a stale value
 * back over fast typing. `initialValue` restores the search when the field
 * remounts, such as after an error screen.
 */
function SearchField({
  initialValue,
  onChange,
}: {
  initialValue: string;
  onChange: (text: string) => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        marginTop: 12,
        height: 44,
        paddingHorizontal: 14,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <FontAwesome name="search" size={14} color={colors.textMuted} />
      <TextInput
        defaultValue={initialValue}
        onChangeText={onChange}
        placeholder="Search your fridge"
        placeholderTextColor={colors.textSubtle}
        accessibilityLabel="Search your fridge"
        returnKeyType="search"
        clearButtonMode="while-editing"
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          flex: 1,
          height: "100%",
          fontFamily: fonts.body,
          fontSize: fontSize.callout,
          color: colors.text,
        }}
      />
    </View>
  );
}

/** The line shown when no food matches the search and filters. */
export function NoMatches({
  onClear,
}: {
  /** Offers a Clear filters link that calls this. Without it, the line suggests adding food. */
  onClear?: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "center",
        gap: 4,
        paddingVertical: 48,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.body,
          fontSize: fontSize.label,
          color: colors.textMuted,
        }}
      >
        {onClear ? "No matches." : "No matches. Tap + to add one."}
      </Text>
      {onClear ? (
        <Pressable onPress={onClear} hitSlop={12} accessibilityRole="button">
          <Text
            style={{
              fontFamily: fonts.bodyStrong,
              fontSize: fontSize.label,
              color: colors.accent,
            }}
          >
            Clear filters
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
