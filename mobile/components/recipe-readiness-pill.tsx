import { View } from "react-native";
import Pill from "@/components/Pill";
import { useTheme } from "@/hooks/useTheme";
import { readinessPillLabel } from "@/lib/cook-readiness";
import type { ReadinessFood } from "@/types/cook";

type ReadinessPillProps = {
  /** The ingredient's food readiness; nothing shows when it is `undefined` or covered. */
  food: ReadinessFood | undefined;
};

/** Shows "Missing" or "Low - have X of Y" on an ingredient the kitchen doesn't fully cover. */
export default function ReadinessPill({ food }: ReadinessPillProps) {
  const { colors } = useTheme();
  const label = food ? readinessPillLabel(food) : null;
  if (!label) return null;
  return (
    <View style={{ alignSelf: "flex-start" }}>
      <Pill label={label} color={colors.crit} border={colors.crit} />
    </View>
  );
}
