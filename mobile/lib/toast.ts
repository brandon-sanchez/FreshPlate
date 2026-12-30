import { create } from "zustand";

/** The toast styles that `ToastHost` knows how to draw. */
export type ToastType = "success" | "error" | "info" | "undo";

/** What to show in a toast. */
export type ToastShowParams = {
  /** Picks the icon and color. Defaults to `success`. */
  type?: ToastType;
  /** The headline, such as "Saved". */
  text1?: string;
  /** An optional detail line under the headline. */
  text2?: string;
  /** How long the toast stays up, in milliseconds. Defaults to 4000. */
  visibilityTime?: number;
  /** Extra data for the toast type; `undo` reads `onUndo` from it. */
  props?: { onUndo?: () => void };
};

/** A shown toast, with an id that changes on every {@link Toast.show}. */
export type ShownToast = ToastShowParams & { id: number };

/**
 * A toast in the stack. `slot` stays the same when a plain toast takes over
 * the place of another, so the host can swap the words without a new entrance.
 */
export type StackedToast = ShownToast & {
  slot: number;
  /** When the slot first appeared, in milliseconds since the epoch. */
  openedAt: number;
  /** False once the toast is on its way out. */
  live: boolean;
};

const DEFAULT_VISIBILITY_MS = 4000;
/** Undo toasts kept at once. The oldest gives way to a fourth. */
const MAX_UNDOS = 3;
/** The least time an uncovered or released toast stays, in milliseconds. */
const MIN_RESUME_MS = 3000;
/** A success this soon after an undo reports on that undo. */
const UNDO_RESULT_MS = 5000;

type ToastState = {
  /** The latest toast, kept after it hides so the host can animate it out. */
  toast: ShownToast | null;
  visible: boolean;
  /** Oldest first. The last live one is in front. */
  stack: StackedToast[];
  /** Extra room, in points, that the screen keeps clear above the tab bar. */
  lift: number;
};

const useToastStore = create<ToastState>(() => ({
  toast: null,
  visible: false,
  stack: [],
  lift: 0,
}));

type Clock = {
  remaining: number;
  startedAt: number;
  timer?: ReturnType<typeof setTimeout>;
};

let nextId = 1;
let held = false;
let timeScale = 1;
let lastUndoAt = 0;
const clocks = new Map<number, Clock>();

function isUndo(toast: ShownToast) {
  return toast.type === "undo";
}

function stopClock(clock: Clock) {
  if (clock.timer === undefined) return;
  clearTimeout(clock.timer);
  clock.timer = undefined;
  clock.remaining -= Date.now() - clock.startedAt;
}

/**
 * Runs the clock of every toast that can be seen, and stops the others: all of
 * them while a finger holds the stack, and an undo while a plain toast covers
 * it, so no undo runs out unseen.
 */
function syncClocks() {
  let covered = false;
  for (const toast of liveToasts().reverse()) {
    const clock = clocks.get(toast.id);
    if (!clock) continue;
    if (held || covered) stopClock(clock);
    else if (clock.timer === undefined) {
      clock.startedAt = Date.now();
      clock.timer = setTimeout(() => leave([toast.id]), clock.remaining);
    }
    if (!isUndo(toast)) covered = true;
  }
}

function liveToasts() {
  return useToastStore.getState().stack.filter((toast) => toast.live);
}

function setStack(stack: StackedToast[]) {
  const front = stack.filter((toast) => toast.live).at(-1);
  useToastStore.setState((state) => ({
    stack,
    toast: front ?? state.toast,
    visible: front !== undefined,
  }));
}

function forget(id: number) {
  const clock = clocks.get(id);
  if (clock) stopClock(clock);
  clocks.delete(id);
}

function leave(ids: number[], nextWindowMs = MIN_RESUME_MS) {
  const frontBefore = liveToasts().at(-1)?.id;
  ids.forEach(forget);
  setStack(
    useToastStore
      .getState()
      .stack.map((toast) => (ids.includes(toast.id) ? { ...toast, live: false } : toast)),
  );
  const front = liveToasts().at(-1);
  if (!front) held = false;
  const clock = front && front.id !== frontBefore ? clocks.get(front.id) : undefined;
  if (clock) {
    stopClock(clock);
    clock.remaining = Math.max(clock.remaining, nextWindowMs * timeScale);
  }
  syncClocks();
}

/**
 * Returns the current toast and whether it is showing, for `ToastHost`.
 */
export function useToastState(): Pick<ToastState, "toast" | "visible"> {
  const toast = useToastStore((s) => s.toast);
  const visible = useToastStore((s) => s.visible);
  return { toast, visible };
}

/** Returns every toast to draw, oldest first, including ones on their way out. */
export function useToastStack() {
  return useToastStore((s) => s.stack);
}

/** Returns how far a screen lifts its toasts, in points. */
export function useToastLift() {
  return useToastStore((s) => s.lift);
}

/** What `ToastHost` reports back about the toasts it draws. */
export const toastStack = {
  /** Takes back one toast's action and gives the undo under it a full window. */
  undo(id: number) {
    const toast = liveToasts().find((candidate) => candidate.id === id);
    if (!toast) return;
    lastUndoAt = Date.now();
    leave([id], toast.visibilityTime ?? DEFAULT_VISIBILITY_MS);
    toast.props?.onUndo?.();
  },
  /**
   * Clears the front toast after a swipe. An undo takes the undos behind it
   * along, and a plain message uncovers them.
   */
  dismiss() {
    const front = liveToasts().at(-1);
    if (!front) return;
    leave(isUndo(front) ? liveToasts().map((toast) => toast.id) : [front.id]);
  },
  /** Stops every clock while a finger is on the stack. */
  hold() {
    held = true;
    syncClocks();
  },
  /** Starts the clocks again, with enough time left to act on the front toast. */
  release() {
    held = false;
    const front = liveToasts().at(-1);
    const clock = front && clocks.get(front.id);
    if (clock) clock.remaining = Math.max(clock.remaining, MIN_RESUME_MS);
    syncClocks();
  },
  /** Drops a toast once it has finished leaving. */
  remove(id: number) {
    setStack(useToastStore.getState().stack.filter((toast) => toast.live || toast.id !== id));
  },
  /** Lifts toasts clear of a bar that a screen keeps above the tab bar. */
  setLift(lift: number) {
    useToastStore.setState({ lift });
  },
  /** Multiplies how long later toasts stay, for people who need more time. */
  setTimeScale(scale: number) {
    timeScale = scale;
  },
};

/**
 * Shows and hides the app's toasts. A plain message replaces the plain message
 * on screen and restarts the timer. Undo messages stack, newest in front, so
 * several quick changes can each be undone. An error stays in front of them
 * until it has been up for its full time.
 */
const Toast = {
  /** Shows `params` until its visibility time runs out or {@link Toast.hide} runs. */
  show(params: ToastShowParams) {
    const live = liveToasts();
    const undos = live.filter(isUndo);
    const isSuccess = params.type === undefined || params.type === "success";
    // The food or recipe coming back already confirms an undo. A message about
    // it would cover the next Undo button.
    if (isSuccess && undos.length > 0 && Date.now() - lastUndoAt < UNDO_RESULT_MS) return;
    const id = nextId++;
    const current = live.find((toast) => !isUndo(toast));
    const waitsBehind = params.type === "undo" && current?.type === "error" ? current : undefined;
    const plain = waitsBehind ? undefined : current;
    const takesOver = plain !== undefined && params.type !== "undo";
    const tooMany = params.type === "undo" && undos.length >= MAX_UNDOS ? undos[0] : undefined;
    if (plain) forget(plain.id);
    if (tooMany) forget(tooMany.id);
    const stack = useToastStore
      .getState()
      .stack.filter((toast) => !(takesOver && toast.id === plain.id))
      .map((toast) =>
        toast.id === plain?.id || toast.id === tooMany?.id ? { ...toast, live: false } : toast,
      );
    const place = waitsBehind
      ? stack.findIndex((toast) => toast.id === waitsBehind.id)
      : stack.length;
    stack.splice(place, 0, {
      ...params,
      id,
      slot: takesOver ? plain.slot : id,
      openedAt: takesOver ? plain.openedAt : Date.now(),
      live: true,
    });
    clocks.set(id, {
      remaining: (params.visibilityTime ?? DEFAULT_VISIBILITY_MS) * timeScale,
      startedAt: Date.now(),
    });
    setStack(stack);
    syncClocks();
  },
  /** Hides every toast on screen, if any. */
  hide() {
    leave(liveToasts().map((toast) => toast.id));
  },
};

export default Toast;
