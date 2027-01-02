import { useEffect, useRef } from "react";
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { FAIL_S } from "@/lib/fail-motion";
import { SERVE_S } from "@/lib/serve-motion";
import { useRecipeWaitStore } from "@/stores/recipeWait";

const THIRD_NOTE_S = 0.22;

/**
 * Tells the cook once how each wait for recipes ended, on any tab: three
 * wooden notes and a tap as the food lands on the plate, or only a tap when
 * the chef looks sorry. With Reduce Motion on, both come at once. The sound
 * stays off while the phone is on silent, and plays over music without
 * stopping it.
 */
export function useWaitCue() {
  const playerRef = useRef<AudioPlayer | null>(null);
  const lastToldRef = useRef<number | null>(null);
  const reducedMotion = useReducedMotion();
  const wait = useRecipeWaitStore((store) => store.wait);
  const ending = wait?.ending;
  const startedAt = wait?.startedAt ?? 0;

  const waiting = wait !== null;
  useEffect(() => {
    if (!waiting || playerRef.current) return;
    playerRef.current = createAudioPlayer(
      require("@/assets/sounds/recipes-ready.wav"),
    );
    void setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: "mixWithOthers",
    }).catch(() => {});
  }, [waiting]);
  useEffect(
    () => () => {
      playerRef.current?.remove();
      playerRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!ending || (ending.kind === "failed" && ending.alreadyShown)) return;
    if (lastToldRef.current === startedAt) return;
    const play = () => {
      void playerRef.current?.seekTo(0).catch(() => {});
      playerRef.current?.play();
    };
    const tap = () => {
      lastToldRef.current = startedAt;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    };
    if (reducedMotion) {
      if (ending.kind === "served") play();
      tap();
      return;
    }
    const now = (Date.now() - startedAt) / 1000;
    const after = (seconds: number, run: () => void) =>
      setTimeout(run, (ending.at + seconds - now) * 1000);
    if (ending.kind === "failed") {
      const timer = after(FAIL_S.sorry, tap);
      return () => clearTimeout(timer);
    }
    const timers = [
      after(SERVE_S.lands - THIRD_NOTE_S, play),
      after(SERVE_S.lands, tap),
    ];
    return () => timers.forEach(clearTimeout);
  }, [ending, reducedMotion, startedAt]);
}
