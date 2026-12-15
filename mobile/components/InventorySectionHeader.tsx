import { memo, useEffect } from "react";
import Feather from "@expo/vector-icons/Feather";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type EntryExitAnimationFunction,
} from "react-native-reanimated";
import { useTheme } from "@/hooks/useTheme";
import type { FoodSection } from "@/lib/foodRows";
import { TAB_SPRING } from "@/lib/motion";
import { SectionHeader } from "@/components/ui/section-header";

type InventorySectionHeaderProps = {
  /** The section, with all of its rows even while it is closed. */
  section: FoodSection;
  /** Whether the section's rows show. */
  open: boolean;
  /** Called with the section's key when the header is tapped. */
  onToggle: (key: string) => void;
  /** Shows a Review link in the header when set. */
  onReview?: () => void;
  /** The animation the header mounts with. */
  entering: EntryExitAnimationFunction;
  /** The animation the header unmounts with. */
  exiting: EntryExitAnimationFunction;
};

/**
 * The header of one collapsible inventory section: a chevron that turns as
 * the section opens and closes, the section's name and food count, and an
 * optional Review link.
 */
function InventorySectionHeader({
  section,
  open,
  onToggle,
  onReview,
  entering,
  exiting,
}: InventorySectionHeaderProps) {
  const { colors } = useTheme();
  const turn = useSharedValue(open ? 90 : 0);
  useEffect(() => {
    turn.value = withSpring(open ? 90 : 0, TAB_SPRING);
  }, [turn, open]);

  const count = section.data.length;
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.value}deg` }],
  }));

  return (
    <Animated.View
      entering={entering}
      exiting={exiting}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 8,
        backgroundColor: colors.bg,
      }}
    >
      <SectionHeader
        title={section.label}
        count={count}
        tone={section.tone === "crit" || section.tone === "warn" ? section.tone : "default"}
        leading={
          <Animated.View style={chevronStyle}>
            <Feather name="chevron-right" size={14} color={colors.textMuted} />
          </Animated.View>
        }
        onPress={() => onToggle(section.key)}
        accessibilityLabel={`${section.label}, ${count} item${count === 1 ? "" : "s"}`}
        accessibilityState={{ expanded: open }}
        action={
          onReview
            ? { label: "Review", onPress: onReview, accessibilityLabel: "Review expired batches" }
            : undefined
        }
        style={{ flex: 1 }}
      />
    </Animated.View>
  );
}

export default memo(InventorySectionHeader);
