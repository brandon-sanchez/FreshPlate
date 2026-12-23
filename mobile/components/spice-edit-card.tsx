import { GripVertical } from "lucide-react-native";
import { memo } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, { LinearTransition } from "react-native-reanimated";
import { FoldChevron } from "@/components/spice-group-card";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/useTheme";
import type { KitchenBasic, KitchenBasicGroup } from "@/lib/kitchen-basics";
import { SLIDE } from "@/lib/motion";
import { CARD_MARGIN, HANDLE_WIDTH, ITEM_INSET } from "@/lib/spice-drag";
import { fontSize, lineHeight, radius } from "@/constants/theme";

const MAKE_ROOM = LinearTransition.duration(SLIDE.duration).easing(SLIDE.easing);

/** Which way a group or item moves by one place. */
export type StepDirection = "up" | "down";

type SpiceEditCardProps = {
  /** The group to show, with its items. */
  group: KitchenBasicGroup;
  /** Whether the group's items show. */
  open: boolean;
  /** The group or item whose place is left empty while its copy is dragged, or `null` when nothing is. */
  liftedId: string | null;
  /** Outlines the closed group that will take the dragged item. */
  targeted: boolean;
  /** Slides rows to their new places when the order changes. */
  slides: boolean;
  /** Called with the height of the group's header, or of an item's row, when it changes. */
  onMeasure: (id: string, height: number) => void;
  /** Called with the group's id when its chevron is tapped. */
  onToggleOpen: (groupId: string) => void;
  /** Called when the group's name is tapped. */
  onEditGroup: (group: KitchenBasicGroup) => void;
  /** Called when an item's name is tapped. */
  onEditBasic: (basic: KitchenBasic) => void;
  /** Called by the group handle's screen reader actions. */
  onStepGroup: (groupId: string, direction: StepDirection) => void;
  /** Called by an item handle's screen reader actions. */
  onStepBasic: (basicId: string, direction: StepDirection) => void;
};

/**
 * Renders one group on the edit screen: a handle to drag it by, its name, and
 * its items when open, each with its own handle. Screen readers move a row
 * with the Move up and Move down actions on its handle.
 */
function SpiceEditCard({
  group,
  open,
  liftedId,
  targeted,
  slides,
  onMeasure,
  onToggleOpen,
  onEditGroup,
  onEditBasic,
  onStepGroup,
  onStepBasic,
}: SpiceEditCardProps) {
  const { colors } = useTheme();
  return (
    <Animated.View
      layout={slides ? MAKE_ROOM : undefined}
      style={[styles.slot, liftedId === group.id && styles.empty]}
    >
      <Card
        padded={false}
        style={[styles.card, targeted && { outlineColor: colors.accent, outlineWidth: 2 }]}
      >
        <SpiceEditHeader
          group={group}
          open={open}
          onMeasure={(height) => onMeasure(group.id, height)}
          onToggleOpen={() => onToggleOpen(group.id)}
          onEdit={() => onEditGroup(group)}
          onStep={(direction) => onStepGroup(group.id, direction)}
        />
        {open
          ? group.basics.map((basic) => (
              <Animated.View
                key={basic.id}
                layout={slides ? MAKE_ROOM : undefined}
                style={liftedId === basic.id && styles.empty}
              >
                <SpiceEditRow
                  basic={basic}
                  onMeasure={(height) => onMeasure(basic.id, height)}
                  onEdit={() => onEditBasic(basic)}
                  onStep={(direction) => onStepBasic(basic.id, direction)}
                />
              </Animated.View>
            ))
          : null}
      </Card>
    </Animated.View>
  );
}

export default memo(SpiceEditCard);

type SpiceEditHeaderProps = {
  /** The group to name and count. */
  group: KitchenBasicGroup;
  /** Whether the group's items show. */
  open: boolean;
  /** Called with the header's height when it changes. */
  onMeasure?: (height: number) => void;
  /** Called when the chevron is tapped. */
  onToggleOpen?: () => void;
  /** Called when the name is tapped. */
  onEdit?: () => void;
  /** Called by the handle's screen reader actions. */
  onStep?: (direction: StepDirection) => void;
};

/** Renders a group's handle, name, item count and chevron. */
export function SpiceEditHeader({
  group,
  open,
  onMeasure,
  onToggleOpen,
  onEdit,
  onStep,
}: SpiceEditHeaderProps) {
  const { colors, fonts } = useTheme();
  const count = group.basics.length;
  return (
    <View
      onLayout={({ nativeEvent }) => onMeasure?.(nativeEvent.layout.height)}
      style={styles.header}
    >
      <Handle name={group.name} onStep={onStep} />
      <Pressable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={`${group.name}, ${countItems(count)}`}
        accessibilityHint="Rename, move or remove"
        style={({ pressed }) => [styles.nameButton, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.groupName, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
          {group.name}
        </Text>
        <Text style={[styles.count, { color: colors.textMuted, fontFamily: fonts.body }]}>
          {countItems(count)}
        </Text>
      </Pressable>
      <Pressable
        onPress={onToggleOpen}
        accessibilityRole="button"
        accessibilityLabel={`Show items in ${group.name}`}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.chevron, { opacity: pressed ? 0.6 : 1 }]}
      >
        <FoldChevron open={open} />
      </Pressable>
    </View>
  );
}

type SpiceEditRowProps = {
  /** The item to name. */
  basic: KitchenBasic;
  /** Called with the row's height when it changes. */
  onMeasure?: (height: number) => void;
  /** Called when the name is tapped. */
  onEdit?: () => void;
  /** Called by the handle's screen reader actions. */
  onStep?: (direction: StepDirection) => void;
  /** Style overrides for the row. */
  style?: StyleProp<ViewStyle>;
};

/** Renders an item's handle and name. */
export function SpiceEditRow({ basic, onMeasure, onEdit, onStep, style }: SpiceEditRowProps) {
  const { colors, fonts } = useTheme();
  return (
    <View
      onLayout={({ nativeEvent }) => onMeasure?.(nativeEvent.layout.height)}
      style={[styles.row, { borderTopColor: colors.border }, style]}
    >
      <Handle name={basic.name} onStep={onStep} />
      <Pressable
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityHint="Rename, move or remove"
        style={({ pressed }) => [styles.nameButton, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.basicName, { color: colors.text, fontFamily: fonts.body }]}>
          {basic.name}
        </Text>
      </Pressable>
    </View>
  );
}

const STEP_ACTIONS = [
  { name: "up", label: "Move up" },
  { name: "down", label: "Move down" },
];

function Handle({
  name,
  onStep,
}: {
  name: string;
  onStep?: (direction: StepDirection) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`Move ${name}`}
      accessibilityActions={STEP_ACTIONS}
      onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) =>
        onStep?.(nativeEvent.actionName === "up" ? "up" : "down")
      }
      style={styles.handle}
    >
      <GripVertical size={20} color={colors.textSubtle} />
    </View>
  );
}

/** Returns a count with its noun, such as "1 item". */
export function countItems(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

const styles = StyleSheet.create({
  slot: { marginHorizontal: CARD_MARGIN },
  empty: { opacity: 0 },
  card: { borderRadius: radius.md },
  header: { minHeight: 62, flexDirection: "row", alignItems: "center" },
  row: {
    minHeight: 48,
    paddingLeft: ITEM_INSET,
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  handle: {
    width: HANDLE_WIDTH,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  nameButton: { flex: 1, minHeight: 48, paddingVertical: 4, justifyContent: "center" },
  groupName: { fontSize: fontSize.heading, lineHeight: lineHeight.heading },
  count: { fontSize: fontSize.label, lineHeight: lineHeight.label },
  basicName: { paddingRight: 16, fontSize: fontSize.body, lineHeight: lineHeight.body },
  chevron: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
});
