import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

let lastRead = true;

/**
 * Returns whether the system Reduce Motion setting is on, and rerenders when
 * it changes. Returns `true` until the setting is first read, and the last
 * value read after that.
 */
export function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(lastRead);
  useEffect(() => {
    let mounted = true;
    const update = (enabled: boolean) => {
      lastRead = enabled;
      if (mounted) setReducedMotion(enabled);
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged", update,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reducedMotion;
}
