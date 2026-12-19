import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useTheme } from "@/hooks/useTheme";

type ListRowProps = {
  /** The row's main text. */
  label: string;
  /** Muted text under the label. */
  detail?: string;
  /** Muted text at the trailing edge, such as a current setting. */
  value?: string;
  /** An icon or thumbnail before the label, drawn in a 20 pt wide slot. */
  leading?: ReactNode;
  /** Content at the trailing edge in place of the chevron, such as a switch. */
  trailing?: ReactNode;
  /** `crit` colors the label for destructive actions such as Sign out. */
  tone?: "default" | "crit";
  /** Makes the row a button with a trailing chevron. */
  onPress?: () => void;
  /** Read by screen readers. Defaults to the label, detail and value, joined by commas. */
  accessibilityLabel?: string;
  testID?: string;
};

/**
 * Renders one row of a settings-style list: optional leading icon, a label
 * with optional detail line, and a trailing value, custom content or chevron.
 * Its touch area extends 4 pt above and below so a single-line row is a 44 pt target.
 */
export function ListRow({
  label,
  detail,
  value,
  leading,
  trailing,
  tone = "default",
  onPress,
  accessibilityLabel,
  testID,
}: ListRowProps) {
  const { colors, fonts, fontSize, spacing } = useTheme();
  const labelColor = tone === "crit" ? colors.crit : colors.text;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel ?? [label, detail, value].filter(Boolean).join(", ")}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        paddingVertical: spacing.listGap,
        opacity: pressed && onPress ? 0.6 : 1,
      })}
    >
      {leading ? <View style={{ width: spacing.xl, alignItems: "center" }}>{leading}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: fontSize.callout, color: labelColor }}>
          {label}
        </Text>
        {detail ? (
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: fontSize.label,
              color: colors.textMuted,
              marginTop: 2,
            }}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={{ fontFamily: fonts.body, fontSize: fontSize.label, color: colors.textMuted }}>
          {value}
        </Text>
      ) : null}
      {trailing ??
        (onPress ? <FontAwesome name="angle-right" size={14} color={colors.textSubtle} /> : null)}
    </Pressable>
  );
}
