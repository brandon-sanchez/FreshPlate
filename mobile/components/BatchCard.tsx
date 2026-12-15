import { Pressable, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useTheme } from "@/hooks/useTheme";
import UrgencyBar from "@/components/UrgencyBar";
import type { DrawnLot } from "@/lib/foodRows";
import { formatAmount, type SubUnit } from "@/lib/amount";
import { expiryLabel } from "@/lib/expiry";
import { fontSize, radius } from "@/constants/theme";

// Border plus padding, so the content stays put when the border thickens.
const CARD_INSET = 15;

type BatchCardProps = {
  /** The batch to show, with its expiry and its place in draw order. */
  batch: DrawnLot;
  /** Called when the card is tapped. */
  onPress: () => void;
  /**
   * Whether the card is picked in a multi-select, such as choosing batches to
   * combine. When set, the card shows a checkbox and reads as one. Omit
   * outside a multi-select.
   */
  selected?: boolean;
  /** The food's smaller unit, such as a clove of garlic, for the amount. */
  subUnit?: SubUnit | null;
};

/**
 * Renders one batch of a food as a card: amount, location, opened state,
 * expiry with an urgency bar, notes, and "Use first" or "Expired" pills.
 */
function BatchCard({ batch, onPress, selected, subUnit = null }: BatchCardProps) {
  const { colors, fonts, card } = useTheme();
  const { lot, days, expired, useFirst } = batch;
  const amount = formatAmount(lot.quantity, lot.unit, lot.is_estimate, subUnit);
  const meta = [capitalize(lot.storage_location)];
  if (lot.opened_at !== null) meta.push("Opened");
  const expiry = expiryLabel(days);
  const expiryColor =
    days === null
      ? colors.textSubtle
      : days < 0
        ? colors.crit
        : days <= 1
          ? colors.warn
          : colors.textMuted;

  const selectable = selected !== undefined;
  const borderWidth = selected ? 2 : 1;
  const label = [amount, ...meta, expiry];
  if (useFirst) label.push("use first");

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selectable ? "checkbox" : "button"}
      accessibilityLabel={label.join(", ")}
      accessibilityState={selectable ? { checked: selected } : undefined}
      style={({ pressed }) => ({
        borderRadius: radius.md,
        borderWidth,
        borderColor: selected ? colors.accent : colors.border,
        padding: CARD_INSET - borderWidth,
        backgroundColor: colors.surface,
        gap: 6,
        opacity: pressed ? 0.85 : 1,
        shadowColor: card.shadowColor,
        shadowOffset: card.shadowOffset,
        shadowOpacity: card.shadowOpacity,
        shadowRadius: card.shadowRadius,
        elevation: card.elevation,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {selectable ? <Checkbox checked={selected} /> : null}
        <Text
          style={{
            flex: 1,
            fontFamily: fonts.bodyStrong,
            fontSize: fontSize.body,
            color: colors.text,
            letterSpacing: -0.2,
          }}
        >
          {amount}
        </Text>
        {useFirst ? (
          <Pill label="Use first" color={colors.accent} background={colors.accentSoft} />
        ) : null}
        {expired ? <Pill label="Expired" color={colors.crit} border={colors.crit} /> : null}
      </View>
      <Text style={{ fontFamily: fonts.body, fontSize: fontSize.caption, color: colors.textMuted }}>
        {meta.join(" · ")}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <UrgencyBar daysUntilExpiration={days} width={92} />
        <Text style={{ fontFamily: fonts.body, fontSize: fontSize.caption, color: expiryColor }}>{expiry}</Text>
      </View>
      {lot.notes ? (
        <Text
          numberOfLines={1}
          style={{ fontFamily: fonts.body, fontSize: fontSize.caption, color: colors.textSubtle }}
        >
          {lot.notes}
        </Text>
      ) : null}
    </Pressable>
  );
}

function Checkbox({ checked }: { checked: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: radius.sm,
        borderWidth: checked ? 0 : 1.5,
        borderColor: colors.textSubtle,
        backgroundColor: checked ? colors.accent : colors.surface,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? <Feather name="check" size={15} color={colors.accentInk} /> : null}
    </View>
  );
}

function Pill({
  label,
  color,
  background = "transparent",
  border = "transparent",
}: {
  label: string;
  color: string;
  background?: string;
  border?: string;
}) {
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

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default BatchCard;
