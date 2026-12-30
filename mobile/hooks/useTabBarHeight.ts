import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tabBarTop } from "@/lib/tab-bar-height";

/**
 * Returns how much of the bottom of a tab screen the tab bar covers, in
 * points, including the bottom safe area.
 */
export function useTabBarHeight() {
  return tabBarTop(useSafeAreaInsets().bottom);
}
