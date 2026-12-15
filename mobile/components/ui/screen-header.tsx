import type { ReactNode } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";

type ScreenHeaderProps = {
  /** The screen's name, such as "Inventory". */
  title: string;
  /** Content on the title's line at the trailing edge, such as a button. */
  accessory?: ReactNode;
  /** Content under the title, such as a count line or a banner. */
  children?: ReactNode;
  /** Outer spacing; the header adds no padding of its own. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Renders a tab screen's large title in the display face, with an optional
 * trailing accessory and content below. The title is a header for VoiceOver.
 * The caller places it below the safe area.
 */
export function ScreenHeader({ title, accessory, children, style, testID }: ScreenHeaderProps) {
  const { colors, fonts, fontSize, lineHeight, spacing } = useTheme();

  return (
    <View testID={testID} style={style}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Text
          accessibilityRole="header"
          style={{
            flex: 1,
            fontFamily: fonts.display,
            fontSize: fontSize.largeTitle,
            lineHeight: lineHeight.largeTitle,
            letterSpacing: -0.6,
            color: colors.text,
          }}
        >
          {title}
        </Text>
        {accessory}
      </View>
      {children}
    </View>
  );
}
