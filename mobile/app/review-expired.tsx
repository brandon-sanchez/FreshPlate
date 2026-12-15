import { Fragment, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useTheme } from "@/hooks/useTheme";
import { useInventoryItems } from "@/hooks/useInventoryItems";
import { useLotOutcome } from "@/hooks/useLotOutcome";
import { useLeaveWhenEmptied } from "@/hooks/useLeaveWhenEmptied";
import LoadingState from "@/components/LoadingState";
import ErrorState from "@/components/ErrorState";
import ExpiredLotRow from "@/components/ExpiredLotRow";
import EmptyState from "@/components/EmptyState";
import { expiredLots } from "@/lib/foodRows";
import { fontSize, radius } from "@/constants/theme";

/**
 * Lists the household's expired batches, most overdue first, so they can be
 * cleared: Still good gives a batch a new date and returns it to stock, Toss
 * records one batch as waste, and Toss all, after a confirmation, records every
 * listed batch. Tosses offer undo in their toast. The screen goes back once
 * the last expired batch leaves the list, and shows an empty state when
 * opened with nothing expired.
 */
export default function ReviewExpiredScreen() {
  const { colors, fonts, card } = useTheme();
  const insets = useSafeAreaInsets();
  const inventory = useInventoryItems();
  const { record } = useLotOutcome();
  const [tossingAll, setTossingAll] = useState(false);

  const expired = useMemo(() => expiredLots(inventory.data ?? []), [inventory.data]);
  const expiredIds = expired.map((e) => e.lot.id).join(",");
  const batches = `${expired.length} batch${expired.length === 1 ? "" : "es"}`;

  // A Toss all that succeeded but left expired batches behind, such as one
  // another phone added meanwhile, takes taps again once the list changes.
  useEffect(() => setTossingAll(false), [expiredIds]);

  const emptied = useLeaveWhenEmptied(expired.length > 0);

  const header = (
    <Stack.Screen
      options={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTintColor: colors.text,
      }}
    />
  );

  if (inventory.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <LoadingState />
      </View>
    );
  }

  if (inventory.isError && !inventory.data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <ErrorState onRetry={() => inventory.refetch()} />
      </View>
    );
  }

  if (emptied) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }}>{header}</View>;
  }

  if (expired.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header}
        <EmptyState
          icon={
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: radius.pill,
                backgroundColor: colors.accentSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FontAwesome name="check" size={24} color={colors.accent} />
            </View>
          }
          title="Nothing expired"
          message="Every batch in your kitchen is still in date."
        />
      </View>
    );
  }

  const tossAll = () => {
    if (tossingAll) return;
    setTossingAll(true);
    record(
      { lotIds: expired.map((e) => e.lot.id), outcome: "tossed", name: "Expired food" },
      () => setTossingAll(false),
    );
  };

  const confirmTossAll = () =>
    Alert.alert(`Toss ${batches}?`, "They are recorded as thrown out. You can undo right after.", [
      { text: "Cancel", style: "cancel" },
      { text: "Toss all", style: "destructive", onPress: tossAll },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16) + 16 }}>
        <View style={{ marginBottom: 14 }}>
          <Text
            style={{ fontFamily: fonts.display, fontSize: fontSize.title, letterSpacing: -0.4, color: colors.text }}
          >
            {`${expired.length} expired ${expired.length === 1 ? "batch" : "batches"}`}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: fontSize.label, color: colors.textMuted, marginTop: 2 }}>
            Recipes and cooking skip these until you keep or toss them.
          </Text>
        </View>

        <View
          style={{
            borderRadius: radius.md,
            backgroundColor: colors.surface,
            shadowColor: card.shadowColor,
            shadowOffset: card.shadowOffset,
            shadowOpacity: card.shadowOpacity,
            shadowRadius: card.shadowRadius,
            elevation: card.elevation,
          }}
        >
          {expired.map((batch, i) => (
            <Fragment key={batch.lot.id}>
              {i > 0 ? (
                <View
                  style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 14 }}
                />
              ) : null}
              <ExpiredLotRow batch={batch} disabled={tossingAll} />
            </Fragment>
          ))}
        </View>

        <TossAllButton count={expired.length} disabled={tossingAll} onPress={confirmTossAll} />
      </ScrollView>
    </View>
  );
}

function TossAllButton({
  count,
  disabled,
  onPress,
}: {
  count: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Toss all"
      style={({ pressed }) => ({
        marginTop: 20,
        height: 48,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.crit,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.callout, color: colors.crit }}>
        Toss all {count}
      </Text>
    </Pressable>
  );
}
