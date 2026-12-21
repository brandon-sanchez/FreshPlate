import { Platform, type AccessibilityRole } from "react-native";

/**
 * The role of a segment that switches between views of one screen: `tab` on
 * Android and `button` on iOS, where VoiceOver then reads "button" and the
 * segment's selected state. React Native's iOS role table has no trait for
 * `tab`, so VoiceOver would read the segment with no role.
 *
 * @see https://github.com/facebook/react-native/blob/v0.81.5/packages/react-native/ReactCommon/react/renderer/components/view/accessibilityPropsConversions.h
 */
export const TAB_ROLE: AccessibilityRole = Platform.OS === "ios" ? "button" : "tab";

/**
 * Props that hide a decorative element, such as an icon beside a label, from
 * VoiceOver and TalkBack. Spread them onto the element.
 */
export const DECORATIVE = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;
