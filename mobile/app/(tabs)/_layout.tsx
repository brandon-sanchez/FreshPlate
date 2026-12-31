import { View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import AppTabs from "@/components/app-tabs";

/**
 * Renders the Home, Inventory, Add item, Recipes and Profile tabs above the
 * tab bar. Ignores touches unless the tabs are the focused screen.
 */
export default function TabLayout() {
  const isFocused = useIsFocused();

  return (
    // iOS accepts taps on the tabs while a screen slides off them. Navigating
    // then makes react-native-screens leave that screen's empty view on top,
    // where it catches every touch.
    <View
      collapsable={false}
      pointerEvents={isFocused ? "auto" : "none"}
      style={{ flex: 1 }}
    >
      <AppTabs />
    </View>
  );
}
