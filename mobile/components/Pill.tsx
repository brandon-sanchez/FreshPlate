import { Text, View } from "react-native";
import { fontSize, radius } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";

type PillProps = {
  /** Text shown in the pill. */
  label: string;
  /** Text color, a theme token such as `colors.crit`. */
  color: string;
  /** Fill color; transparent when omitted. */
  background?: string;
  /** Outline color; no visible outline when omitted. */
  border?: string;
};

/** A small rounded status label, such as "Expired" on a batch or "Missing" on an ingredient. */
export default function Pill({
  label,
  color,
  background = "transparent",
  border = "transparent",
}: PillProps) {
  const { fonts } = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: border,
        backgroundColor: background,
      }}
    >
      <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.caption, color, letterSpacing: -0.1 }}>
        {label}
      </Text>
    </View>
  );
}
