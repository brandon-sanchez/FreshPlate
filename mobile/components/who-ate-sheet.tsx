import { useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import BlockButton from "@/components/block-button";
import StepButton from "@/components/step-button";
import { useReducedMotion } from "@/hooks/useReducedMotion";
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
import { card, fontSize, lineHeight, radius, spacing } from "@/constants/theme";

type WhoAteSheetProps = {
  /** The confirmed cook to record eaters for; `null` hides the sheet. */
  cookEventId: string | null;
  /**
   * Called after the eaters are saved, and on "Skip, just me", which keeps
   * the default the database already recorded: the cook, at 1 serving.
   */
  onClose: () => void;
};

/**
 * A bottom sheet that asks how many servings the cook ate and how many went
 * to guests, then records them for the cook. Each amount steps by half a
 * serving, or takes an exact amount typed after tapping it.
 */
export default function WhoAteSheet({ cookEventId, onClose }: WhoAteSheetProps) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const setEaters = useSetCookEaters();
  const [myself, setMyself] = useState(1);
  const [guests, setGuests] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  // isPending turns true a render after mutate, so two taps in one frame would both send.
  const saveInFlight = useRef(false);

  const eaters = userId ? eatersFor(userId, myself, guests) : null;
  const saving = setEaters.isPending;

  const save = () => {
    if (!cookEventId || !eaters || saveInFlight.current) return;
    saveInFlight.current = true;
    Keyboard.dismiss();
    setFailure(null);
    setEaters.mutate(
      { cookEventId, eaters },
      {
        onSuccess: onClose,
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
  const skip = () => {
    if (!saveInFlight.current) onClose();
  };
  const tapBackdrop = () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else skip();
  };

  return (
    <Modal
      visible={cookEventId !== null}
      transparent
      animationType={reducedMotion ? "none" : "slide"}
      onRequestClose={skip}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={-insets.bottom}
        style={styles.backdrop}
      >
        <Pressable
          testID="who-ate-backdrop"
          accessibilityLabel="Skip, just me"
          onPress={tapBackdrop}
          style={styles.backdropTap}
        />
        <Pressable
          accessible={false}
          accessibilityViewIsModal
          onPress={Keyboard.dismiss}
          style={[
            styles.sheet,
            { backgroundColor: colors.bg, paddingBottom: insets.bottom + spacing.xl },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text, fontFamily: fonts.display }]}
          >
            Who ate?
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.body }]}>
            Counts toward your stats.
          </Text>
          <View style={[styles.rows, card, { backgroundColor: colors.surface }]}>
            <ServingsRow
              title="Myself"
              hint="Servings I ate"
              servings={myself}
              minTyped={SMALLEST_EATEN}
              onChange={setMyself}
            />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <ServingsRow
              title="Guests"
              hint="Servings guests ate. Not counted in anyone's stats."
              servings={guests}
              minTyped={NOT_EATEN}
              onChange={setGuests}
            />
          </View>
          {failure ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.error, { color: colors.crit, fontFamily: fonts.bodyStrong }]}
            >
              {failure}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <BlockButton
              label={saving ? "Saving…" : "Save"}
              variant="primary"
              disabled={!eaters || saving}
              onPress={save}
            />
            <BlockButton
              label="Skip, just me"
              variant="secondary"
              disabled={saving}
              onPress={skip}
            />
          </View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type ServingsRowProps = {
  title: string;
  hint: string;
  servings: number;
  minTyped: number;
  onChange: (servings: number) => void;
};

function ServingsRow({ title, hint, servings, minTyped, onChange }: ServingsRowProps) {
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
          {hint}
        </Text>
      </View>
      <View style={styles.stepper}>
        <StepButton
          icon="minus"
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
            hitSlop={{ top: 5, bottom: 5 }}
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
          label={`More servings for ${title}`}
          disabled={servings >= MAX_SERVINGS}
          onPress={() => onChange(stepServings(servings, 1))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.25)" },
  backdropTap: { flex: 1 },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
  },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 6,
    borderRadius: radius.pill,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  title: { fontSize: fontSize.title, lineHeight: lineHeight.title, letterSpacing: -0.44 },
  subtitle: { fontSize: fontSize.label, lineHeight: lineHeight.label, marginTop: spacing.xs },
  rows: { marginTop: spacing.lg, paddingHorizontal: spacing.rowPad },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.rowPad },
  divider: { height: StyleSheet.hairlineWidth },
  copy: { flex: 1 },
  rowTitle: { fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  hint: { fontSize: fontSize.label, lineHeight: lineHeight.label, marginTop: 2 },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  amountBox: { width: 52, height: 34, alignItems: "center", justifyContent: "center" },
  amount: { fontSize: fontSize.body, textAlign: "center", fontVariant: ["tabular-nums"] },
  input: { borderWidth: 1.5, borderRadius: radius.sm, padding: 0 },
  error: { fontSize: fontSize.label, lineHeight: lineHeight.label, marginTop: spacing.md },
  actions: { gap: spacing.listGap, marginTop: spacing.lg },
});
