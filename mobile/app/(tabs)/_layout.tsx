import { View } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTabs from "@/components/app-tabs";
import AwayChef from "@/components/fridge-chef/away-chef";
import { useWaitCue } from "@/hooks/useWaitCue";
import { TabBarHeightContext, tabBarTop } from "@/lib/tab-bar";

/**
 * Renders the app's tabs, with the small chef over them while recipes cook.
 * Ignores touches unless the tabs are the focused screen.
 */
export default function TabLayout() {
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  useWaitCue();

  return (
    // iOS accepts taps on the tabs while a screen slides off them. Navigating
    // then makes react-native-screens leave that screen's empty view on top,
    // where it catches every touch.
    <View
      collapsable={false}
      pointerEvents={isFocused ? "auto" : "none"}
      style={{ flex: 1 }}
    >
      <TabBarHeightContext value={tabBarTop(insets.bottom)}>
        <AppTabs />
      </TabBarHeightContext>
      <AwayChef />
    </View>
  );
}
