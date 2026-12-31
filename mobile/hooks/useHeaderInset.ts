import { useContext } from "react";
import { HeaderHeightContext } from "@react-navigation/elements";
import { isLiquidGlassAvailable } from "expo-glass-effect";

/**
 * Returns how much of the top of a pushed screen its header covers, in
 * points. Zero where the header is opaque, because the screen starts below it.
 */
export function useHeaderInset() {
  const height = useContext(HeaderHeightContext) ?? 0;
  return isLiquidGlassAvailable() ? height : 0;
}
