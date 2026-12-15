import * as Haptics from "expo-haptics";
import { Vibration } from "react-native";

/**
 * Tells the cook a step's timer has ended, with a success haptic and a
 * vibration.
 */
export function alertTimerEnded(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => {},
  );
  Vibration.vibrate();
}
