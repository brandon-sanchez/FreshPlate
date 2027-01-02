import { DynamicColorIOS } from "react-native";
import { NativeTabs } from "expo-router/native-tabs";
import { colors, fonts } from "@/constants/theme";
import { useRecipeWaitStore } from "@/stores/recipeWait";

const TABS = [
  { name: "index", label: "Home", icon: require("@/assets/icons/home.png") },
  { name: "inventory", label: "Inventory", icon: require("@/assets/icons/inventory.png") },
  { name: "recipes", label: "Recipes", icon: require("@/assets/icons/recipes.png") },
  { name: "profile", label: "Profile", icon: require("@/assets/icons/profile.png") },
] as const;

const INK = DynamicColorIOS({ light: colors.light.text, dark: colors.dark.text });
const SELECTED_INK = DynamicColorIOS({ light: colors.light.accent, dark: colors.dark.accent });
const LABEL_SIZE = 11;

/**
 * Renders the Home, Inventory, Recipes and Profile tabs under Apple's tab
 * bar: Liquid Glass from iOS 26, which shrinks as the page scrolls down, and
 * the blurred bar before that. Its icons and labels turn light while the dark
 * kitchen is behind it.
 */
export default function AppTabs() {
  const kitchenShown = useRecipeWaitStore((store) => store.kitchenShown);
  const ink = kitchenShown ? colors.dark.text : INK;
  const selectedInk = kitchenShown ? colors.dark.accent : SELECTED_INK;

  return (
    <NativeTabs
      minimizeBehavior="onScrollDown"
      iconColor={{ default: ink, selected: selectedInk }}
      labelStyle={{
        default: { fontFamily: fonts.bodyStrong, fontSize: LABEL_SIZE, color: ink },
        selected: { fontFamily: fonts.bodyStrong, fontSize: LABEL_SIZE, color: selectedInk },
      }}
    >
      {TABS.map(({ name, label, icon }) => (
        // The screens add the safe areas themselves, so UIKit must not add
        // them to their scroll views again.
        <NativeTabs.Trigger key={name} name={name} disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon src={icon} />
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
