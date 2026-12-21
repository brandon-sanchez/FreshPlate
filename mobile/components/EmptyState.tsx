import { Pressable, Text, View } from "react-native";
import { ReactNode } from "react";
import { useTheme } from "@/hooks/useTheme";

const ICON_CIRCLE = 56;

type EmptyStateProps = {
  /**
   * Decoration drawn above the title as given and hidden from screen readers.
   * Wrap a glyph in {@link EmptyStateIcon} for the standard circle.
   */
  icon?: ReactNode;
  /** Bold line saying what's missing. */
  title: string;
  /** Muted line under the title, such as how to add the first item. */
  message?: string;
  /** Label of the optional call to action; shown only with `onCtaPress`. */
  ctaLabel?: string;
  /** Called when the call to action is tapped; shown only with `ctaLabel`. */
  onCtaPress?: () => void;
};

/**
 * Draws an empty-state glyph inside the 56 pt `accentSoft` circle from `DESIGN.md`.
 *
 * @param children - A 24 pt glyph in the `accent` color.
 */
export function EmptyStateIcon({ children }: { children: ReactNode }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={{
        width: ICON_CIRCLE,
        height: ICON_CIRCLE,
        borderRadius: radius.pill,
        backgroundColor: colors.accentSoft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </View>
  );
}

/**
 * Renders the app's one empty state, per `DESIGN.md`: an icon, a display-face
 * title, a muted message and an optional accent button. Fills and centers in
 * its parent.
 */
function EmptyState({ icon, title, message, ctaLabel, onCtaPress }: EmptyStateProps) {
  const { colors, fonts, fontSize, lineHeight, radius, spacing } = useTheme();

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 48,
        paddingHorizontal: spacing.xxxl,
        gap: 10,
      }}
    >
      {icon ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ marginBottom: spacing.xs }}
        >
          {icon}
        </View>
      ) : null}
      <Text
        accessibilityRole="header"
        style={{
          color: colors.text,
          fontFamily: fonts.display,
          fontSize: fontSize.heading,
          textAlign: "center",
          letterSpacing: -0.3,
        }}
      >
        {title}
      </Text>
      {message ? (
        <Text
          style={{
            color: colors.textMuted,
            fontFamily: fonts.body,
            fontSize: fontSize.label,
            textAlign: "center",
            lineHeight: lineHeight.label,
          }}
        >
          {message}
        </Text>
      ) : null}
      {ctaLabel && onCtaPress ? (
        <Pressable
          onPress={onCtaPress}
          accessibilityRole="button"
          hitSlop={4}
          style={({ pressed }) => ({
            marginTop: spacing.md,
            paddingVertical: 10,
            backgroundColor: colors.accent,
            paddingHorizontal: spacing.cardPad,
            borderRadius: radius.pill,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Text
            style={{
              color: colors.accentInk,
              fontFamily: fonts.bodyStrong,
              fontSize: fontSize.label,
              letterSpacing: -0.1,
            }}
          >
            {ctaLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default EmptyState;
