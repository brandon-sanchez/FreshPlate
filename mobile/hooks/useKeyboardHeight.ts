import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Returns how much of the screen the keyboard covers, in points, or 0 while it
 * is closed. On iOS it changes as the keyboard starts to move, and on Android
 * once it has moved.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
