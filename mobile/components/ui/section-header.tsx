import type { ReactNode } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";

type SectionHeaderAction = {
  /** The link's text, such as "See all". */
  label: string;
  /** Called when the link is tapped. */
  onPress: () => void;
  /** Read by screen readers in place of the label, such as "Review expired batches". */
  accessibilityLabel?: string;
};

type SectionHeaderProps = {
  /** The section's name, shown uppercase. */
  title: string;
  /** How many things the section holds, shown after the title. */
  count?: number;
  /** A muted line under the title. */
  subtitle?: string;
  /** Colors the title: `crit` for expired, `warn` for expiring soon. */
  tone?: "default" | "crit" | "warn";
  /** Content before the title, such as a disclosure chevron. */
  leading?: ReactNode;
  /** Makes the title, count and leading content one button, such as a collapse toggle. */
  onPress?: () => void;
  /** Passed to the title button, such as `{ expanded }` for a collapsible section. */
  accessibilityState?: { expanded?: boolean };
  /** Read by screen readers for the title button. */
  accessibilityLabel?: string;
  /** A link at the trailing edge, such as "See all". */
  action?: SectionHeaderAction;
  /** Outer spacing; the header adds no padding of its own. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Renders the small uppercase heading above a group of rows or cards, with an
 * optional count, subtitle, leading content and trailing link.
 */
export function SectionHeader({
  title,
  count,
  subtitle,
  tone = "default",
  leading,
  onPress,
  accessibilityState,
  accessibilityLabel,
  action,
  style,
  testID,
}: SectionHeaderProps) {
  const { colors, fonts, fontSize } = useTheme();
  const titleColor =
    tone === "crit" ? colors.crit : tone === "warn" ? colors.warn : colors.textMuted;

  const heading = (
    <>
      {leading}
      <Text
        accessibilityRole={onPress ? undefined : "header"}
        style={{
          fontFamily: fonts.bodyStrong,
          fontSize: fontSize.caption,
          color: titleColor,
          textTransform: "uppercase",
          letterSpacing: 1,
        }}
      >
        {title}
      </Text>
      {count !== undefined ? (
        <Text
          style={{
            fontFamily: fonts.body,
            fontSize: fontSize.caption,
            color: colors.textSubtle,
            fontVariant: ["tabular-nums"],
          }}
        >
          {count}
        </Text>
      ) : null}
    </>
  );
  const headingRow = { flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 6 } as const;

  return (
    <View testID={testID} style={style}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {onPress ? (
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={accessibilityState}
            style={({ pressed }) => [headingRow, { minHeight: 28, opacity: pressed ? 0.6 : 1 }]}
          >
            {heading}
          </Pressable>
        ) : (
          <View style={headingRow}>{heading}</View>
        )}
        {action ? (
          <Pressable
            onPress={action.onPress}
            hitSlop={12}
            accessibilityRole="link"
            accessibilityLabel={action.accessibilityLabel ?? action.label}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.caption, color: colors.accent }}>
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {subtitle ? (
        <Text
          style={{
            fontFamily: fonts.body,
            fontSize: fontSize.caption,
            color: colors.textSubtle,
            marginTop: 3,
          }}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}
