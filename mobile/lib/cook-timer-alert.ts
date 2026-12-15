import * as Haptics from "expo-haptics";
import { Vibration } from "react-native";

/**
 * Tells the cook a step's timer has ended, with a success haptic and a
 * vibration.
 *
 * @param stepIndex - The zero-based index of the step whose timer ended.
 */
export function alertTimerEnded(stepIndex: number): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => {},
  );
  Vibration.vibrate();
}
