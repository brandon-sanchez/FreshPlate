import { createContext, useContext } from "react";
import { Platform } from "react-native";

/** Height of the tab bar Android draws, in points. */
export const GLASS_BAR_HEIGHT = 72;
const IOS_BAR_HEIGHT = 49;

/** Returns the gap between Android's tab bar and the bottom of the screen, in points. */
export function glassBarBottom(bottomInset: number) {
  return Math.max(bottomInset, 12);
}

/**
 * Returns how far the top edge of the tab bar sits above the bottom of the
 * screen, in points, so floating content such as toasts can clear it. On iOS
 * this is the bar at full size, also while a scroll has shrunk it.
 *
 * @param bottomInset - The window's bottom safe-area inset in points. Inside a
 *   tab, iOS counts the bar in the inset, so use {@link useTabBarHeight} there.
 */
export function tabBarTop(bottomInset: number) {
  return Platform.OS === "ios"
    ? bottomInset + IOS_BAR_HEIGHT
    : glassBarBottom(bottomInset) + GLASS_BAR_HEIGHT;
}

/** Gives the tab screens the height that {@link useTabBarHeight} returns. */
export const TabBarHeightContext = createContext(0);

/** Returns how much of a tab screen's bottom edge the tab bar covers, in points. */
export function useTabBarHeight() {
  return useContext(TabBarHeightContext);
}
