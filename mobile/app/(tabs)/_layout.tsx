import { View } from "react-native";
import { Tabs } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import AwayChef from "@/components/fridge-chef/away-chef";
import GlassTabBar from "@/components/glass-tab-bar";
import { useWaitCue } from "@/hooks/useWaitCue";

/**
 * Renders the Home, Inventory, Add item, Recipes and Profile tabs above the
 * glass tab bar, with the small chef over them while recipes cook. Ignores
 * touches unless the tabs are the focused screen.
 */
export default function TabLayout() {
  const isFocused = useIsFocused();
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
      <Tabs tabBar={(props) => <GlassTabBar {...props} />}
        screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: "Home" }} />
        <Tabs.Screen name="inventory" options={{ title: "Inventory" }} />
        <Tabs.Screen name="add-item" options={{ title: "Add item" }} />
        <Tabs.Screen name="recipes" options={{ title: "Recipes" }} />
        <Tabs.Screen name="profile" options={{ title: "Profile" }} />
      </Tabs>
      <AwayChef />
    </View>
  );
}
