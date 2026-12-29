import { AccessibilityInfo } from "react-native";
import { useAuthStore } from "@/stores/auth";
import { useRecipeRequestStore } from "@/stores/recipeRequest";
import { firstRequest } from "./options";

// react-native-web leaves these out, and the app calls them.
Object.assign(AccessibilityInfo, {
  isReduceTransparencyEnabled: async () => false,
  sendAccessibilityEvent: () => {},
  announceForAccessibilityWithOptions: () => {},
});

if (firstRequest !== null) {
  // The Recipes screen drops a request that arrives before sign-in finishes.
  const stop = useAuthStore.subscribe(({ householdId }) => {
    if (householdId === null) return;
    stop();
    useRecipeRequestStore.setState({ pending: firstRequest });
  });
}

// A browser sends a click after a mouse drag, which would press whatever the
// drag began on. A finger on a phone never does.
const DRAG_DISTANCE = 10;
let start = { x: 0, y: 0 };
window.addEventListener("pointerdown", ({ clientX: x, clientY: y }) => { start = { x, y }; }, true);
window.addEventListener("click", (event) => {
  const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
  if (event.detail > 0 && event.isTrusted && moved > DRAG_DISTANCE) event.stopPropagation();
}, true);
navigator.vibrate = () => true;
