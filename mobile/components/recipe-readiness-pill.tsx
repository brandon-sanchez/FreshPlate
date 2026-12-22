import { View } from "react-native";
import Pill from "@/components/Pill";
import { useTheme } from "@/hooks/useTheme";
import { readinessPill } from "@/lib/cook-readiness";
import type { ReadinessFood } from "@/types/cook";

type ReadinessPillProps = {
  /** The ingredient's food readiness; nothing shows when it is `undefined` or covered. */
  food: ReadinessFood | undefined;
};

/**
 * Shows "Missing" or "Low - have X of Y" in the critical color on an
 * ingredient that blocks cooking, or "Can't check this one" in muted colors.
 */
export default function ReadinessPill({ food }: ReadinessPillProps) {
  const { colors } = useTheme();
  const pill = food ? readinessPill(food) : null;
  if (!pill) return null;
  return (
    <View style={{ alignSelf: "flex-start" }}>
      <Pill
        label={pill.label}
        color={pill.blocksCooking ? colors.crit : colors.textMuted}
        border={pill.blocksCooking ? colors.crit : colors.border}
      />
    </View>
  );
}
