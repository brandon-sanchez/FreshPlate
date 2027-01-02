import { useEffect } from "react";
import { useFrameCallback, useSharedValue } from "react-native-reanimated";

const LONGEST_STEP_MS = 50;

/**
 * Returns a shared value that counts the seconds since the scene opened. A
 * stall, such as the app going to the background, pauses it.
 *
 * @param stillAt - Holds the clock at this second, or `null` to let it run.
 * @param from - The second a running clock starts at.
 */
export function useSceneClock(stillAt: number | null, from = 0) {
  const seconds = useSharedValue(stillAt ?? from);
  const frames = useFrameCallback(({ timeSincePreviousFrame }) => {
    const step = Math.min(timeSincePreviousFrame ?? 0, LONGEST_STEP_MS);
    seconds.set(seconds.get() + step / 1000);
  }, false);

  useEffect(() => {
    if (stillAt !== null) {
      seconds.set(stillAt);
      return;
    }
    frames.setActive(true);
    return () => frames.setActive(false);
  }, [frames, seconds, stillAt]);

  return seconds;
}
