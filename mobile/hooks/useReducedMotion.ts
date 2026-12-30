import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * Returns whether the system Reduce Motion setting is on, and rerenders when
 * it changes. Returns `true` until the setting is read.
 */
export function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReducedMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged", setReducedMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reducedMotion;
}
