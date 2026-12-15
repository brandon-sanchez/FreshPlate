import { useEffect, useId, useMemo, useReducer } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { readCookSteps, type CookStep } from "@/lib/cook-steps";
import { useActiveCookStore } from "@/stores/activeCook";
import { useCookSessionStore, type StepTimer } from "@/stores/cookSession";

const MS_PER_SECOND = 1000;

/** The active cook as cook mode shows it, one step at a time. */
export type CookMode = {
  /** The recipe's steps, ready to show. */
  steps: CookStep[];
  /** The zero-based index of the step on screen. */
  stepIndex: number;
  isFirst: boolean;
  isLast: boolean;
  /** Each step's timer, keyed by zero-based step index. */
  timers: Record<number, StepTimer>;
  /** Moves to a step, clamped to the recipe's steps. */
  goTo: (index: number) => void;
  next: () => void;
  back: () => void;
  /** Starts a timed step's timer; does nothing on an untimed step or a running or paused timer. */
  startTimer: (index: number) => void;
  pauseTimer: (index: number) => void;
  resumeTimer: (index: number) => void;
  clearTimer: (index: number) => void;
};

/**
 * Returns the active cook's steps, the step on screen and the step timers,
 * or `null` with no active cook.
 *
 * Reads the recipe from `useActiveCookStore` and the step and timers from
 * `useCookSessionStore`, and rerenders when either changes. A timer keeps
 * running while the cook moves between steps. Keeps the screen awake while
 * mounted with an active cook.
 */
export function useCookMode(): CookMode | null {
  const recipe = useActiveCookStore((s) => s.activeCook?.recipe ?? null);
  const keepAwakeTag = useId();
  const cooking = recipe !== null;
  useEffect(() => {
    if (!cooking) return;
    // Android rejects while no activity is in front, and the screen sleeps as usual.
    activateKeepAwakeAsync(keepAwakeTag).catch(() => {});
    return () => void deactivateKeepAwake(keepAwakeTag);
  }, [cooking, keepAwakeTag]);
  const stepIndex = useCookSessionStore((s) => s.stepIndex);
  const timers = useCookSessionStore((s) => s.timers);
  const steps = useMemo(() => (recipe ? readCookSteps(recipe) : []), [recipe]);
  if (!recipe) return null;
  const { goTo, next, back, startTimer, pauseTimer, resumeTimer, clearTimer } =
    useCookSessionStore.getState();
  return {
    steps,
    stepIndex,
    isFirst: stepIndex === 0,
    isLast: stepIndex === steps.length - 1,
    timers,
    goTo,
    next,
    back,
    startTimer,
    pauseTimer,
    resumeTimer,
    clearTimer,
  };
}

/**
 * Returns a step timer's remaining milliseconds: 0 once done, the stored
 * value while paused, and `null` with no timer.
 *
 * While the timer runs, rerenders each time the remaining time crosses a
 * whole second, so `formatTimer` output stays current, and stops once it
 * reaches 0.
 */
export function useTimerRemaining(timer: StepTimer | undefined): number | null {
  const endsAt = timer?.state === "running" ? timer.endsAt : null;
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    if (endsAt === null) return;
    let handle: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const remaining = endsAt - Date.now();
      if (remaining <= 0) return;
      handle = setTimeout(() => {
        rerender();
        schedule();
      }, remaining % MS_PER_SECOND || MS_PER_SECOND);
    };
    schedule();
    return () => clearTimeout(handle);
  }, [endsAt]);

  if (!timer) return null;
  switch (timer.state) {
    case "running":
      return Math.max(0, timer.endsAt - Date.now());
    case "paused":
      return timer.remainingMs;
    case "done":
      return 0;
  }
}
