import { View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { getUrgency, radius } from "@/constants/theme";

type UrgencyBarProps = {
  daysUntilExpiration: number | null;
  width?: number;
};

/**
 * Draws a thin bar whose color and fill show how soon a food expires, from
 * {@link getUrgency}. An expired food fills the bar, and a `null`
 * `daysUntilExpiration` draws an empty track.
 */
function UrgencyBar({ daysUntilExpiration, width = 60 }: UrgencyBarProps) {
  const { colors } = useTheme();

  if (daysUntilExpiration === null) {
    return (
      <View
        style={{
          width,
          height: 4,
          borderRadius: radius.pill,
          backgroundColor: colors.surfaceAlt,
        }}
      />
    );
  }

  const { level, progress } = getUrgency(daysUntilExpiration);
  const barColor =
    level === "crit" ? colors.crit : level === "warn" ? colors.warn : colors.ok;
  const trackColor = colors.surfaceAlt;
  const fillProgress = daysUntilExpiration < 0 ? 1 : progress;

  return (
    <View
      style={{
        width,
        height: 4,
        borderRadius: radius.pill,
        backgroundColor: trackColor,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: `${Math.max(8, fillProgress * 100)}%`,
          height: "100%",
          backgroundColor: barColor,
          borderRadius: radius.pill,
        }}
      />
    </View>
  );
}

export default UrgencyBar;
