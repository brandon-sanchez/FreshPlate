import { useRef, useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import SectionLabel from "@/components/SectionLabel";
import { useTheme } from "@/hooks/useTheme";
import {
  type UsedUpFood,
  useRecentlyUsedUp,
  useRestoreUsedUp,
} from "@/hooks/useRecentlyUsedUp";
import { parseExactAmount } from "@/lib/fillLevel";
import { fontSize, radius } from "@/constants/theme";

type RecentlyUsedUpProps = {
  /** The inventory search text. Only foods whose name contains it are listed. */
  search: string;
  /** Receives the restored batch's lot id once a restore succeeds. */
  onRestored: (lotId: string) => void;
  /**
   * Called once the opened list or a Restore form has laid out, so the
   * screen can scroll it clear of the tab bar.
   */
  onExpand?: () => void;
};

const SLOP = 6;
const SIDE_MARGIN = 16;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Renders the inventory's collapsed "Recently used up" section, which lists
 * the foods the household ran out of in the last 14 days. Each food's Restore
 * pill opens a form that asks how much is left, turns into Cancel while the
 * form is open, and restores the food through
 * {@link useRecentlyUsedUp}. Renders nothing when no food matches.
 */
export default function RecentlyUsedUp({ search, onRestored, onExpand }: RecentlyUsedUpProps) {
  const { colors, fonts } = useTheme();
  const usedUp = useRecentlyUsedUp();
  const [open, setOpen] = useState(false);
  const expandOnLayout = useScrollOnceAfterOpen(onExpand);

  const needle = search.trim().toLowerCase();
  const foods = (usedUp.data ?? []).filter((food) => food.name.toLowerCase().includes(needle));
  if (foods.length === 0) return null;

  const count = `${foods.length} food${foods.length === 1 ? "" : "s"}`;
  return (
    <View testID="recently-used-up" style={{ paddingHorizontal: SIDE_MARGIN }}>
      <Pressable
        onPress={() => {
          if (!open) expandOnLayout.arm();
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Recently used up, ${count}`}
        accessibilityState={{ expanded: open }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          minHeight: 28,
          paddingTop: 14,
          paddingBottom: 8,
        }}
      >
        <Feather name={open ? "chevron-down" : "chevron-right"} size={14} color={colors.textMuted} />
        <Text
          style={{
            fontFamily: fonts.bodyStrong,
            fontSize: fontSize.caption,
            color: colors.textMuted,
            textTransform: "uppercase",
            letterSpacing: 1,
          }}
        >
          Recently used up
        </Text>
        <Text style={{ fontFamily: fonts.body, fontSize: fontSize.caption, color: colors.textSubtle }}>
          {foods.length}
        </Text>
      </Pressable>
      {open ? (
        <View testID="recently-used-up-list" style={{ gap: 6 }} onLayout={expandOnLayout.onLayout}>
          {foods.map((food) => (
            <UsedUpRow
              key={food.lotId}
              food={food}
              onRestored={onRestored}
              onExpand={onExpand}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

type UsedUpRowProps = {
  food: UsedUpFood;
  onRestored: (lotId: string) => void;
  onExpand?: () => void;
};

function UsedUpRow({ food, onRestored, onExpand }: UsedUpRowProps) {
  const { colors, fonts, card } = useTheme();
  const restore = useRestoreUsedUp({ onRestored });
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const expandOnLayout = useScrollOnceAfterOpen(onExpand);
  // A ref, not only mutation state, so two taps in one frame cannot both restore.
  const firedRef = useRef(false);
  const amount = parseExactAmount(text, food.wholeUnitsOnly);
  // Stays busy after success until the refetch drops the row.
  const busy = restore.isPending || restore.isSuccess;

  const confirm = () => {
    if (amount === null || firedRef.current) return;
    firedRef.current = true;
    Keyboard.dismiss();
    restore.mutate(
      { food, quantity: amount },
      { onError: () => (firedRef.current = false) },
    );
  };

  return (
    <View
      style={{
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        shadowColor: card.shadowColor,
        shadowOffset: card.shadowOffset,
        shadowOpacity: card.shadowOpacity,
        shadowRadius: card.shadowRadius,
        elevation: card.elevation,
        padding: 12,
        gap: 12,
        opacity: busy ? 0.5 : 1,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text
            numberOfLines={1}
            style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.body, color: colors.text, letterSpacing: -0.2 }}
          >
            {food.name}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: fontSize.caption, color: colors.textMuted }}>
            {usedUpLabel(food.depletedAt)}
          </Text>
        </View>
        {/* The open form has its own Restore button, so the pill turns into
            Cancel there and goes away once the restore is being saved. */}
        {busy ? null : (
          <Pressable
            onPress={() => {
              if (!editing) expandOnLayout.arm();
              setEditing(!editing);
            }}
            accessibilityRole="button"
            accessibilityLabel={editing ? `Cancel restoring ${food.name}` : `Restore ${food.name}`}
            accessibilityState={{ expanded: editing }}
            hitSlop={SLOP}
            style={({ pressed }) => ({
              height: 32,
              paddingHorizontal: 12,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: editing ? colors.border : colors.accent,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                fontFamily: fonts.bodyStrong,
                fontSize: fontSize.label,
                color: editing ? colors.textMuted : colors.accent,
                letterSpacing: -0.1,
              }}
            >
              {editing ? "Cancel" : "Restore"}
            </Text>
          </Pressable>
        )}
      </View>

      {editing ? (
        <View
          testID={`restore-form-${food.lotId}`}
          style={{ gap: 8 }}
          onLayout={expandOnLayout.onLayout}
        >
          <SectionLabel text="How much is left?" inline />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                flex: 1,
                height: 44,
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 14,
                borderRadius: radius.md,
                backgroundColor: colors.surfaceAlt,
              }}
            >
              <TextInput
                value={text}
                onChangeText={setText}
                onSubmitEditing={confirm}
                autoFocus
                editable={!busy}
                placeholder="Amount left"
                placeholderTextColor={colors.textSubtle}
                keyboardType={food.wholeUnitsOnly ? "number-pad" : "decimal-pad"}
                returnKeyType="done"
                accessibilityLabel={`Amount of ${food.name} left, in ${food.unit}`}
                style={{ flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: fontSize.body }}
              />
              <Text style={{ fontFamily: fonts.body, fontSize: fontSize.callout, color: colors.textMuted }}>
                {food.unit}
              </Text>
            </View>
            <Pressable
              onPress={confirm}
              disabled={amount === null || busy}
              accessibilityRole="button"
              accessibilityLabel={`Confirm restoring ${food.name}`}
              accessibilityState={{ disabled: amount === null || busy }}
              style={{
                height: 44,
                paddingHorizontal: 18,
                borderRadius: radius.md,
                backgroundColor: colors.accent,
                alignItems: "center",
                justifyContent: "center",
                opacity: amount === null || busy ? 0.5 : 1,
              }}
            >
              <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.callout, color: colors.accentInk }}>
                Restore
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function useScrollOnceAfterOpen(onExpand: (() => void) | undefined) {
  const armed = useRef(false);
  return {
    arm: () => {
      armed.current = true;
    },
    onLayout: () => {
      if (!armed.current) return;
      armed.current = false;
      onExpand?.();
    },
  };
}

function usedUpLabel(depletedAt: string): string {
  const startOfDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(new Date(depletedAt))) / DAY_MS);
  if (days <= 0) return "Used up today";
  if (days === 1) return "Used up yesterday";
  return `Used up ${days} days ago`;
}
