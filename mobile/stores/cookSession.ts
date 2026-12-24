import { AppState } from "react-native";
import { create } from "zustand";
import { readCookSteps } from "@/lib/cook-steps";
import { alertTimerEnded } from "@/lib/cook-timer-alert";
import { useActiveCookStore } from "@/stores/activeCook";

const MS_PER_MINUTE = 60_000;

/**
 * One step's timer. Steps without an entry have no timer.
 *
 * - `running`: counting down to `endsAt`, in epoch milliseconds.
 * - `paused`: stopped with `remainingMs` left.
 * - `done`: ended and alerted; stays until cleared or restarted.
 */
export type StepTimer =
  | { state: "running"; endsAt: number }
  | { state: "paused"; remainingMs: number }
  | { state: "done" };

type CookSessionState = {
  /** The active cook this session belongs to, or `null` with no active cook. */
  operationId: string | null;
  /** The zero-based index of the step on screen. */
  stepIndex: number;
  /** Each step's timer, keyed by zero-based step index. */
  timers: Record<number, StepTimer>;
  goTo: (index: number) => void;
  next: () => void;
  back: () => void;
  startTimer: (index: number) => void;
  pauseTimer: (index: number) => void;
  resumeTimer: (index: number) => void;
  clearTimer: (index: number) => void;
};

/**
 * Creates the in-memory store for stepping through the active cook and
 * timing its steps.
 *
 * The session follows `activeCookStore`: whenever the active cook's
 * `operationId` changes, including when the cook ends or the cook signs out,
 * it cancels every timer and returns to the first step. With no active cook
 * every action does nothing.
 *
 * - `goTo` moves to a step, clamped to the recipe's steps; `next` and `back`
 *   move by one. Moving never touches timers, and several steps may each
 *   run a timer.
 * - `startTimer` starts a timed step's timer for its full length. It does
 *   nothing on an untimed step or a running or paused timer, and restarts a
 *   done one.
 * - `pauseTimer`, `resumeTimer` and `clearTimer` act on one step's timer.
 *   Pausing a timer already past its end ends it.
 *
 * When a running timer reaches its end, it becomes `done` and
 * `onTimerEnded` is called once with its step index, at the latest when the
 * app returns to the foreground. A timer paused, cleared or reset before its
 * end never calls it.
 *
 * @param options - What the session follows and whom it alerts.
 * @param options.activeCookStore - The active cook to follow.
 * @param options.onTimerEnded - Alerts the cook that a step's timer ended.
 */
export function createCookSessionStore({
  activeCookStore = useActiveCookStore,
  onTimerEnded = alertTimerEnded,
}: {
  activeCookStore?: typeof useActiveCookStore;
  onTimerEnded?: (stepIndex: number) => void;
} = {}) {
  return create<CookSessionState>((set, get) => {
    const timeouts = new Map<number, ReturnType<typeof setTimeout>>();
    const activeRecipe = () =>
      activeCookStore.getState().activeCook?.recipe ?? null;
    const operationIdOf = (state: ReturnType<typeof activeCookStore.getState>) =>
      state.activeCook?.operationId ?? null;

    function setTimer(index: number, timer: StepTimer | null) {
      const timers = { ...get().timers };
      if (timer) timers[index] = timer;
      else delete timers[index];
      set({ timers });
    }

    function cancel(index: number) {
      clearTimeout(timeouts.get(index));
      timeouts.delete(index);
    }

    function end(index: number) {
      cancel(index);
      setTimer(index, { state: "done" });
      onTimerEnded(index);
    }

    function run(index: number, remainingMs: number) {
      const endsAt = Date.now() + remainingMs;
      setTimer(index, { state: "running", endsAt });
      timeouts.set(index, setTimeout(() => end(index), remainingMs));
    }

    // iOS suspends JavaScript timers in the background, so a timer that ran
    // out there ends as soon as the app is back in front.
    AppState.addEventListener("change", (appState) => {
      if (appState !== "active") return;
      for (const [index, timer] of Object.entries(get().timers)) {
        if (timer.state === "running" && timer.endsAt <= Date.now())
          end(Number(index));
      }
    });

    activeCookStore.subscribe((state) => {
      const operationId = operationIdOf(state);
      if (operationId === get().operationId) return;
      timeouts.forEach(clearTimeout);
      timeouts.clear();
      set({ operationId, stepIndex: 0, timers: {} });
    });

    return {
      operationId: operationIdOf(activeCookStore.getState()),
      stepIndex: 0,
      timers: {},
      goTo: (index) => {
        const stepCount = activeRecipe()?.steps.length ?? 0;
        if (stepCount === 0) return;
        set({ stepIndex: Math.min(Math.max(index, 0), stepCount - 1) });
      },
      next: () => get().goTo(get().stepIndex + 1),
      back: () => get().goTo(get().stepIndex - 1),
      startTimer: (index) => {
        const recipe = activeRecipe();
        const minutes = recipe && readCookSteps(recipe)[index]?.minutes;
        const current = get().timers[index];
        if (!minutes || (current && current.state !== "done")) return;
        run(index, minutes * MS_PER_MINUTE);
      },
      pauseTimer: (index) => {
        const current = get().timers[index];
        if (current?.state !== "running") return;
        const remainingMs = current.endsAt - Date.now();
        if (remainingMs <= 0) {
          end(index);
          return;
        }
        cancel(index);
        setTimer(index, { state: "paused", remainingMs });
      },
      resumeTimer: (index) => {
        const current = get().timers[index];
        if (current?.state !== "paused") return;
        run(index, current.remainingMs);
      },
      clearTimer: (index) => {
        if (!(index in get().timers)) return;
        cancel(index);
        setTimer(index, null);
      },
    };
  });
}

/** The app's cook session, following `useActiveCookStore`. */
export const useCookSessionStore = createCookSessionStore();
