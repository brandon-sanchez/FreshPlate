import { useEffect, useState } from "react";
import { useFrameCallback, useSharedValue } from "react-native-reanimated";
import { STILL_S, tossPeakAt, tossesBy } from "@/lib/chef-motion";

type WaitClockOptions = {
  /** When the wait began, in epoch milliseconds. */
  startedAt: number;
  /** False pauses the picture and the toss count. */
  running: boolean;
  /** Holds the picture at one still moment. */
  reducedMotion: boolean;
};

/**
 * Keeps the time of one wait for recipes. Returns the seconds the picture is
 * drawn from, updated every frame, and the number of tosses so far, which
 * rerenders at each toss's peak.
 *
 * Both follow the real time since `startedAt`, so two screens showing one
 * wait agree, and a wait catches up after the app was in the background. With
 * Reduce Motion on the picture stays still while the toss count goes on.
 */
export function useWaitClock({
  startedAt,
  running,
  reducedMotion,
}: WaitClockOptions) {
  const seconds = useSharedValue(STILL_S);
  const [tosses, setTosses] = useState(() => tossesBy(secondsSince(startedAt)));
  const moving = running && !reducedMotion;
  const frames = useFrameCallback(() => {
    seconds.set((Date.now() - startedAt) / 1000);
  }, false);

  useEffect(() => {
    frames.setActive(moving);
    if (reducedMotion) seconds.set(STILL_S);
    return () => frames.setActive(false);
  }, [frames, moving, reducedMotion, seconds]);

  useEffect(() => {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const now = secondsSince(startedAt);
      const count = tossesBy(now);
      setTosses(count);
      timer = setTimeout(update, (tossPeakAt(count + 1) - now) * 1000);
    };
    update();
    return () => clearTimeout(timer);
  }, [running, startedAt]);

  return { seconds, tosses };
}

function secondsSince(startedAt: number) {
  return (Date.now() - startedAt) / 1000;
}
