import { screen } from "@testing-library/react-native";

/**
 * Returns the native scroll views on screen, outermost first. Lists such as
 * FlatList render one each and pass it their own props.
 */
export function scrollViews() {
  return screen.container.queryAll((node) => node.type === "RCTScrollView");
}
