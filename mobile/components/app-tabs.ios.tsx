import {
  Icon,
  Label,
  NativeTabs,
  type NativeTabOptions,
} from "expo-router/unstable-native-tabs";
import { useTheme } from "@/hooks/useTheme";

// Every tab screen pads its own content for the status bar and tab bar. The
// system's automatic insets would add that space a second time. Expo Router
// passes this react-native-screens option through but leaves it out of its types.
const OWN_INSETS = {
  overrideScrollViewContentInsetAdjustmentBehavior: false,
} as NativeTabOptions;

/**
 * Renders the app's five tabs with the system tab bar, which draws Liquid
 * Glass on iOS 26 and later and follows the phone's own glass settings.
 */
export default function AppTabs() {
  const { colors } = useTheme();

  return (
    <NativeTabs tintColor={colors.accent}>
      <NativeTabs.Trigger name="index" options={OWN_INSETS}>
        <Icon sf="house.fill" />
        <Label>Home</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inventory" options={OWN_INSETS}>
        <Icon sf="refrigerator.fill" />
        <Label>Inventory</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="add-item" options={OWN_INSETS}>
        <Icon sf="plus.circle.fill" />
        <Label>Add item</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="recipes" options={OWN_INSETS}>
        <Icon sf="book.fill" />
        <Label>Recipes</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" options={OWN_INSETS}>
        <Icon sf="person.fill" />
        <Label>Profile</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
