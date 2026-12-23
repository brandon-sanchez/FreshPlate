import { ChevronDown } from "lucide-react-native";
import { memo, useEffect, type Ref, type RefObject } from "react";
import { Pressable, StyleSheet, Text, type ScrollView, type View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import CheckRow from "@/components/check-row";
import SpiceAddField from "@/components/spice-add-field";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/useTheme";
import { foodNameKey } from "@/lib/foodName";
import type { KitchenBasic, KitchenBasicGroup } from "@/lib/kitchen-basics";
import { COLLAPSE } from "@/lib/motion";
import { fontSize, lineHeight, radius } from "@/constants/theme";

type SpiceGroupCardProps = {
  /** The group to show, with its items. */
  group: KitchenBasicGroup;
  /** Whether the group's items and its add box show. */
  open: boolean;
  /** Called with the group's id when its header is tapped. */
  onToggleOpen: (groupId: string) => void;
  /** Called when an item is ticked or unticked. */
  onTick: (basic: KitchenBasic, onHand: boolean) => void;
  /** Called with a name typed or picked in the group's add box. */
  onAdd: (name: string, groupId: string) => void;
  /** {@link foodNameKey} of every food in stock. Cooking deducts items named like one. */
  stocked: ReadonlySet<string>;
  /** The item to highlight, if it is in this group. */
  highlightedId: string | null;
  /** Receives the highlighted item's row. */
  highlightedRef: Ref<View>;
  /** The screen's scroll view. */
  scrollRef: RefObject<ScrollView | null>;
};

/**
 * Renders one group of spices as a card that folds: its name and how many of
 * its items are ticked, then a row to tick each item and a box to add more.
 */
function SpiceGroupCard({
  group,
  open,
  onToggleOpen,
  onTick,
  onAdd,
  stocked,
  highlightedId,
  highlightedRef,
  scrollRef,
}: SpiceGroupCardProps) {
  const { colors, fonts } = useTheme();
  const ticked = group.basics.filter((b) => b.onHand).length;
  return (
    <Card padded={false} style={[styles.card, open && styles.openCard]}>
      <Pressable
        onPress={() => onToggleOpen(group.id)}
        accessibilityRole="button"
        accessibilityLabel={`${group.name}, ${ticked} ticked`}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.header, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
          {group.name}
        </Text>
        {ticked > 0 ? (
          <Text style={[styles.count, { color: colors.textMuted, fontFamily: fonts.body }]}>
            {ticked}
          </Text>
        ) : null}
        <FoldChevron open={open} />
      </Pressable>
      {open ? (
        <>
          {group.basics.map((basic) => (
            <CheckRow
              key={basic.id}
              ref={basic.id === highlightedId ? highlightedRef : undefined}
              highlighted={basic.id === highlightedId}
              role="checkbox"
              label={basic.name}
              detail={
                basic.onHand && stocked.has(foodNameKey(basic.name))
                  ? "In your kitchen too, so cooking deducts it"
                  : undefined
              }
              checked={basic.onHand}
              onPress={() => onTick(basic, !basic.onHand)}
            />
          ))}
          <SpiceAddField
            group={group}
            onAdd={(name) => onAdd(name, group.id)}
            scrollRef={scrollRef}
          />
        </>
      ) : null}
    </Card>
  );
}

/** Renders the chevron of a fold, which points down while closed and turns over to open. */
export function FoldChevron({ open }: { open: boolean }) {
  const { colors } = useTheme();
  const turn = useSharedValue(open ? 180 : 0);
  useEffect(() => {
    turn.set(withTiming(open ? 180 : 0, COLLAPSE));
  }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <Animated.View style={style}>
      <ChevronDown size={20} color={colors.textMuted} />
    </Animated.View>
  );
}

export default memo(SpiceGroupCard);

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 20, borderRadius: radius.md },
  openCard: { paddingBottom: 16 },
  header: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  name: { flex: 1, fontSize: fontSize.heading, lineHeight: lineHeight.heading },
  count: { fontSize: fontSize.label, fontVariant: ["tabular-nums"] },
});
