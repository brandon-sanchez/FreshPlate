import type { LucideIcon } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import BlockButton from "@/components/block-button";
import { ToastHost } from "@/components/toastConfig";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";

const TALL_HEIGHT = 640;
const SHORT_MIN_HEIGHT = 300;
const FOOTER_TOP_PADDING = 8;
const FOOTER_BUTTON_HEIGHT = 48;

type SheetProps = {
  /** Whether the sheet shows. */
  open: boolean;
  /** Called when the person closes the sheet without finishing. */
  onClose: () => void;
  /** The heading beside the close button. */
  title: string;
  /** The text of the button that closes the sheet. */
  closeLabel: "Cancel" | "Close";
  /** `tall` keeps one height while its content changes; `short` fits its content. */
  size: "tall" | "short";
  /** Mounted when the sheet opens and unmounted once it has closed. */
  children: ReactNode;
};

/**
 * Renders a bottom sheet with a title and a close button. It stays above the
 * keyboard and below the status bar, and tapping outside it closes it. Toasts
 * show above its {@link SheetFooter} while it is open.
 */
export function Sheet({ open, onClose, title, closeLabel, size, children }: SheetProps) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const keyboardHeight = useKeyboardHeight();
  const footerHeight = FOOTER_TOP_PADDING + FOOTER_BUTTON_HEIGHT + useFooterBottomPadding();
  return (
    <Modal
      visible={open}
      transparent
      animationType={reducedMotion ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[styles.backdrop, { paddingTop: insets.top }]}
      >
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={[
            styles.sheet,
            size === "tall" ? { height: TALL_HEIGHT } : { minHeight: SHORT_MIN_HEIGHT },
            { backgroundColor: colors.bg },
          ]}
        >
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: colors.text, fontFamily: fonts.display }]}
            >
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text
                style={[styles.closeText, { color: colors.accent, fontFamily: fonts.bodyStrong }]}
              >
                {closeLabel}
              </Text>
            </Pressable>
          </View>
          {children}
          <View style={[styles.underKeyboard, { backgroundColor: colors.bg }]} />
        </View>
      </KeyboardAvoidingView>
      {open ? <ToastHost bottomInset={keyboardHeight + footerHeight} /> : null}
    </Modal>
  );
}

type SheetFieldProps = {
  /** The text in the field. */
  value: string;
  /** Called with the whole text after each edit. */
  onChangeText: (text: string) => void;
  /** Called by the keyboard's Done key, which leaves the keyboard open. */
  onSubmit: () => void;
  /** Shown while the field is empty. */
  placeholder: string;
  /** Read by screen readers. */
  label: string;
  /** The most characters the field takes. */
  maxLength: number;
  /** Opens the keyboard with the sheet. */
  autoFocus?: boolean;
};

/** Renders the one text field of a {@link Sheet}, ringed while it has focus. */
export function SheetField({
  value,
  onChangeText,
  onSubmit,
  placeholder,
  label,
  maxLength,
  autoFocus,
}: SheetFieldProps) {
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmit}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      autoFocus={autoFocus}
      submitBehavior="submit"
      returnKeyType="done"
      autoCapitalize="sentences"
      autoComplete="off"
      autoCorrect={false}
      maxLength={maxLength}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      accessibilityLabel={label}
      style={[
        styles.field,
        {
          backgroundColor: colors.surfaceAlt,
          borderColor: focused ? colors.accent : colors.surfaceAlt,
          color: colors.text,
          fontFamily: fonts.body,
        },
      ]}
    />
  );
}

type SheetFooterProps = {
  /** The text of the button that finishes the sheet. */
  label: string;
  /** Dims the button and ignores taps. */
  disabled: boolean;
  /** Called when the button is tapped. */
  onPress: () => void;
};

/** Renders the button at the bottom of a {@link Sheet} that finishes it. */
export function SheetFooter({ label, disabled, onPress }: SheetFooterProps) {
  const paddingBottom = useFooterBottomPadding();
  return (
    <View style={[styles.footer, { paddingBottom }]}>
      <BlockButton label={label} disabled={disabled} onPress={onPress} variant="primary" />
    </View>
  );
}

type SheetButtonProps = {
  /** The button's text. */
  label: string;
  /** Drawn before the label at 18 pt, in the label's color. */
  icon?: LucideIcon;
  /** `crit` is for removing something. */
  tone?: "accent" | "crit";
  /** Fills the button with the card color. */
  filled?: boolean;
  /** Dims the button and ignores taps. */
  disabled?: boolean;
  /** Called when the button is tapped. */
  onPress: () => void;
  /** Layout overrides, such as sharing a row. */
  style?: StyleProp<ViewStyle>;
};

/** Renders a button for an action inside a {@link Sheet} other than finishing it. */
export function SheetButton({
  label,
  icon: Icon,
  tone = "accent",
  filled = false,
  disabled = false,
  onPress,
  style,
}: SheetButtonProps) {
  const { colors, fonts } = useTheme();
  const color = colors[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        filled && { backgroundColor: colors.surface },
        { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
        style,
      ]}
    >
      {Icon ? <Icon size={18} color={color} /> : null}
      <Text style={[styles.buttonText, { color, fontFamily: fonts.bodyStrong }]}>{label}</Text>
    </Pressable>
  );
}

function useFooterBottomPadding(): number {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardHeight() > 0;
  return keyboardOpen ? spacing.md : Math.max(insets.bottom, spacing.md);
}

/** Renders a muted line of explanation inside a {@link Sheet}. */
export function SheetNote({ children }: { children: string }) {
  const { colors, fonts } = useTheme();
  return (
    <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.body }]}>
      {children}
    </Text>
  );
}

/**
 * Renders the line under a {@link SheetField} that says why its text can't be
 * saved. It keeps its height while `message` is `null`, so nothing jumps.
 */
export function SheetError({ message }: { message: string | null }) {
  const { colors, fonts } = useTheme();
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.error, { color: colors.crit, fontFamily: fonts.body }]}
    >
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderCurve: "continuous",
  },
  // iOS keyboards have rounded top corners that show what is behind them.
  underKeyboard: { position: "absolute", top: "100%", left: 0, right: 0, height: 48 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 14,
    paddingRight: 10,
    paddingBottom: 10,
    paddingLeft: 20,
  },
  title: { flex: 1, fontSize: fontSize.title, lineHeight: lineHeight.title },
  close: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  closeText: { fontSize: fontSize.body },
  field: {
    marginHorizontal: 16,
    marginBottom: 4,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderCurve: "continuous",
    borderWidth: 2,
    fontSize: fontSize.body,
  },
  button: {
    minHeight: 48,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: radius.md,
    borderCurve: "continuous",
  },
  buttonText: { flexShrink: 1, fontSize: fontSize.body, textAlign: "center" },
  footer: { paddingTop: FOOTER_TOP_PADDING, paddingHorizontal: 16 },
  note: {
    paddingTop: 14,
    paddingHorizontal: 20,
    fontSize: fontSize.callout,
    lineHeight: lineHeight.callout,
  },
  error: {
    minHeight: 22,
    paddingTop: 4,
    paddingHorizontal: 20,
    fontSize: fontSize.label,
    lineHeight: lineHeight.label,
  },
});
