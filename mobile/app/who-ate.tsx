import { useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import StepButton from "@/components/step-button";
import { RecipePressable } from "@/components/recipe-motion";
import { useSetCookEaters } from "@/hooks/useSetCookEaters";
import { NoConnectionError } from "@/lib/cook-api";
import { useTheme } from "@/hooks/useTheme";
import {
  MAX_SERVINGS,
  NOT_EATEN,
  SMALLEST_EATEN,
  eatersFor,
  formatServings,
  parseServings,
  stepServings,
} from "@/lib/who-ate";
import { useAuthStore } from "@/stores/auth";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";

/**
 * A sheet that asks how many servings the cook ate and how many went to
 * guests, then records them for the confirmed cook in the `cookEventId` param.
 * Each amount steps by half a serving, or takes an exact amount typed after
 * tapping it. Closing the sheet without saving keeps what the database already
 * recorded: the cook, at 1 serving. On iOS, the sheet can't be dragged closed
 * while a save is in flight.
 */
export default function WhoAteScreen() {
  const { cookEventId } = useLocalSearchParams<{ cookEventId?: string }>();
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const setEaters = useSetCookEaters();
  const [myself, setMyself] = useState(1);
  const [guests, setGuests] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  // isPending turns true a render after mutate, so two taps in one frame would both send.
  const saveInFlight = useRef(false);

  if (!cookEventId) return <Redirect href="/" />;

  const eaters = userId ? eatersFor(userId, myself, guests) : null;
  const saving = setEaters.isPending;
  const canSave = eaters !== null && !saving;

  const save = () => {
    if (!eaters || saveInFlight.current) return;
    saveInFlight.current = true;
    Keyboard.dismiss();
    setFailure(null);
    setEaters.mutate(
      { cookEventId, eaters },
      {
        onSuccess: () => router.back(),
        onError: (error) =>
          setFailure(
            error instanceof NoConnectionError
              ? "Couldn't save. Check your connection and try again."
              : "Couldn't save who ate.",
          ),
        onSettled: () => {
          saveInFlight.current = false;
        },
      },
    );
  };

  return (
    <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
      <Stack.Screen options={{ gestureEnabled: !saving }} />
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text, fontFamily: fonts.display }]}
        >
          Who ate?
        </Text>
        <RecipePressable
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ disabled: !canSave, busy: saving }}
          style={[styles.save, { opacity: canSave ? 1 : 0.4 }]}
        >
          <Text style={[styles.saveLabel, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
            {saving ? "Saving…" : "Save"}
          </Text>
        </RecipePressable>
      </View>
      <ServingsRow title="You" servings={myself} minTyped={SMALLEST_EATEN} onChange={setMyself} />
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      <ServingsRow title="Guests" servings={guests} minTyped={NOT_EATEN} onChange={setGuests} />
      {failure ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.crit, fontFamily: fonts.bodyStrong }]}
        >
          {failure}
        </Text>
      ) : null}
    </View>
  );
}

type ServingsRowProps = {
  title: string;
  servings: number;
  minTyped: number;
  onChange: (servings: number) => void;
};

function ServingsRow({ title, servings, minTyped, onChange }: ServingsRowProps) {
  const { colors, fonts } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = formatServings(servings);

  const type = (text: string) => {
    setDraft(text);
    const typed = parseServings(text, minTyped);
    if (typed !== null) onChange(typed);
  };

  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <Text style={[styles.rowTitle, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
          {title}
        </Text>
        <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.body }]}>
          servings
        </Text>
      </View>
      <View style={styles.stepper}>
        <StepButton
          icon="minus"
          variant="quiet"
          label={`Fewer servings for ${title}`}
          disabled={servings <= 0}
          onPress={() => onChange(stepServings(servings, -1))}
        />
        {draft === null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title}, ${shown} ${servings === 1 ? "serving" : "servings"}`}
            accessibilityHint="Type an exact amount"
            onPress={() => setDraft("")}
            style={styles.amountBox}
          >
            <Text style={[styles.amount, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
              {shown}
            </Text>
          </Pressable>
        ) : (
          <TextInput
            autoFocus
            value={draft}
            placeholder={shown}
            placeholderTextColor={colors.textMuted}
            onChangeText={type}
            onBlur={() => setDraft(null)}
            onSubmitEditing={() => setDraft(null)}
            keyboardType="decimal-pad"
            selectionColor={colors.accent}
            maxLength={5}
            accessibilityLabel={`${title} servings`}
            style={[
              styles.amountBox,
              styles.amount,
              styles.input,
              { borderColor: colors.accent, color: colors.text, fontFamily: fonts.bodyStrong },
            ]}
          />
        )}
        <StepButton
          icon="plus"
          variant="quiet"
          label={`More servings for ${title}`}
          disabled={servings >= MAX_SERVINGS}
          onPress={() => onChange(stepServings(servings, 1))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingTop: spacing.xxl, paddingHorizontal: spacing.xl },
  header: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm },
  title: {
    flex: 1,
    fontSize: fontSize.title,
    lineHeight: lineHeight.title,
    letterSpacing: -0.44,
  },
  save: { minWidth: 52, minHeight: 44, alignItems: "flex-end", justifyContent: "center" },
  saveLabel: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.listGap,
  },
  divider: { height: StyleSheet.hairlineWidth },
  copy: { flex: 1 },
  rowTitle: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  hint: { fontSize: fontSize.label, lineHeight: lineHeight.label },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  amountBox: { width: 52, height: 44, alignItems: "center", justifyContent: "center" },
  amount: { fontSize: fontSize.body, textAlign: "center", fontVariant: ["tabular-nums"] },
  input: { borderWidth: 1.5, borderRadius: radius.sm, padding: 0 },
  error: { fontSize: fontSize.label, lineHeight: lineHeight.label, marginTop: spacing.sm },
});
