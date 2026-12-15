import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, type AppStateStatus } from "react-native";
import { createActiveCookStore } from "@/stores/activeCook";
import { createCookSessionStore } from "@/stores/cookSession";
import type { RecipeSuggestion } from "@/types/recipes";

let mockUuidCount = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    `11111111-1111-4111-8111-${String(++mockUuidCount).padStart(12, "0")}`,
}));

const MINUTE = 60_000;
const recipe: RecipeSuggestion = {
  recipe_id: "r1",
  title: "Rice",
  cook_time_minutes: 30,
  servings: 2,
  ingredients: [
    { name: "Rice", inventory_item_id: "i1", use_amount: 1, unit: "cup" },
  ],
  steps: [
    { instruction: "Rinse the rice" },
    { instruction: "Simmer\nCover and cook.", minutes: 10, uses: ["i1"] },
    { instruction: "Rest\nLeave it covered.", minutes: 5 },
    { instruction: "Fluff and serve", minutes: 0 },
  ],
  match_percent: 90,
  saves_expiring: [],
};

let activeCook: ReturnType<typeof createActiveCookStore>;
let onTimerEnded: jest.Mock;

async function startCook() {
  await activeCook.getState().start("u1", "h1", recipe);
}

function createSession() {
  return createCookSessionStore({ activeCookStore: activeCook, onTimerEnded });
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  activeCook = createActiveCookStore();
  onTimerEnded = jest.fn();
  await activeCook.getState().hydrate("u1", "h1");
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("does nothing while no cook is active", () => {
  const session = createSession();
  session.getState().next();
  session.getState().startTimer(1);
  expect(session.getState()).toMatchObject({
    operationId: null,
    stepIndex: 0,
    timers: {},
  });
});

it("moves between steps within the recipe", async () => {
  await startCook();
  const session = createSession();
  const { goTo, next, back } = session.getState();

  back();
  expect(session.getState().stepIndex).toBe(0);
  next();
  next();
  expect(session.getState().stepIndex).toBe(2);
  goTo(99);
  expect(session.getState().stepIndex).toBe(3);
  next();
  expect(session.getState().stepIndex).toBe(3);
  goTo(-4);
  expect(session.getState().stepIndex).toBe(0);
});

it("keeps a timer running across steps and alerts once when it ends", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  session.getState().next();
  session.getState().next();
  session.getState().back();

  jest.advanceTimersByTime(10 * MINUTE - 1);
  expect(session.getState().timers[1]).toEqual({
    state: "running",
    endsAt: expect.any(Number),
  });
  expect(onTimerEnded).not.toHaveBeenCalled();

  jest.advanceTimersByTime(1);
  expect(session.getState().timers[1]).toEqual({ state: "done" });
  expect(onTimerEnded).toHaveBeenCalledTimes(1);
  expect(onTimerEnded).toHaveBeenCalledWith(1);

  jest.advanceTimersByTime(60 * MINUTE);
  expect(onTimerEnded).toHaveBeenCalledTimes(1);
});

it("ends a timer that ran out in the background once the app is back in front", async () => {
  const appStateListeners: ((state: AppStateStatus) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appStateListeners.push(listener);
    return { remove: jest.fn() };
  });
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  session.getState().startTimer(2);
  const returnToApp = () => appStateListeners.forEach((listener) => listener("active"));

  jest.setSystemTime(Date.now() + 6 * MINUTE);
  returnToApp();
  expect(session.getState().timers[1]).toMatchObject({ state: "running" });
  expect(session.getState().timers[2]).toEqual({ state: "done" });
  expect(onTimerEnded).toHaveBeenCalledWith(2);

  jest.setSystemTime(Date.now() + 5 * MINUTE);
  returnToApp();
  expect(session.getState().timers[1]).toEqual({ state: "done" });

  jest.runAllTimers();
  expect(onTimerEnded).toHaveBeenCalledTimes(2);
});

it("ends a timer paused after its end passed in the background", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(2);

  jest.setSystemTime(Date.now() + 6 * MINUTE);
  session.getState().pauseTimer(2);
  expect(session.getState().timers[2]).toEqual({ state: "done" });
  expect(onTimerEnded).toHaveBeenCalledTimes(1);

  jest.runAllTimers();
  expect(onTimerEnded).toHaveBeenCalledTimes(1);
});

it("ends a step's timer its full length after starting", async () => {
  await startCook();
  const session = createSession();
  const startedAt = Date.now();
  session.getState().startTimer(2);
  expect(session.getState().timers[2]).toEqual({
    state: "running",
    endsAt: startedAt + 5 * MINUTE,
  });
});

it("shifts the end by the time a timer spent paused", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  jest.advanceTimersByTime(4 * MINUTE);
  session.getState().pauseTimer(1);
  expect(session.getState().timers[1]).toEqual({
    state: "paused",
    remainingMs: 6 * MINUTE,
  });

  jest.advanceTimersByTime(30 * MINUTE);
  expect(onTimerEnded).not.toHaveBeenCalled();

  session.getState().resumeTimer(1);
  jest.advanceTimersByTime(6 * MINUTE - 1);
  expect(onTimerEnded).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(onTimerEnded).toHaveBeenCalledTimes(1);
});

it("ignores a second start while a timer runs or is paused, and restarts a done one", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(2);
  jest.advanceTimersByTime(2 * MINUTE);
  session.getState().startTimer(2);
  session.getState().pauseTimer(2);
  session.getState().startTimer(2);
  expect(session.getState().timers[2]).toEqual({
    state: "paused",
    remainingMs: 3 * MINUTE,
  });

  session.getState().resumeTimer(2);
  jest.advanceTimersByTime(3 * MINUTE);
  expect(session.getState().timers[2]).toEqual({ state: "done" });
  session.getState().startTimer(2);
  jest.advanceTimersByTime(5 * MINUTE);
  expect(onTimerEnded).toHaveBeenCalledTimes(2);
});

it("cancels a cleared timer without alerting", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  jest.advanceTimersByTime(MINUTE);
  session.getState().clearTimer(1);
  expect(session.getState().timers).toEqual({});
  jest.advanceTimersByTime(60 * MINUTE);
  expect(onTimerEnded).not.toHaveBeenCalled();
});

it("cannot start a timer on an untimed step", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(0);
  session.getState().startTimer(3);
  session.getState().startTimer(99);
  expect(session.getState().timers).toEqual({});
});

it("runs timers on several steps at once", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  jest.advanceTimersByTime(MINUTE);
  session.getState().startTimer(2);

  jest.advanceTimersByTime(5 * MINUTE);
  expect(onTimerEnded.mock.calls).toEqual([[2]]);
  expect(session.getState().timers[1]?.state).toBe("running");

  jest.advanceTimersByTime(4 * MINUTE);
  expect(onTimerEnded.mock.calls).toEqual([[2], [1]]);
  expect(session.getState().timers).toEqual({
    1: { state: "done" },
    2: { state: "done" },
  });
});

it("resets and cancels every timer when the cook ends", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  session.getState().goTo(2);

  await activeCook.getState().clear();
  expect(session.getState()).toMatchObject({
    operationId: null,
    stepIndex: 0,
    timers: {},
  });
  jest.advanceTimersByTime(60 * MINUTE);
  expect(onTimerEnded).not.toHaveBeenCalled();
});

it("starts fresh for the next cook", async () => {
  const session = createSession();
  await startCook();
  const firstCook = activeCook.getState().activeCook!.operationId;
  expect(session.getState().operationId).toBe(firstCook);
  session.getState().startTimer(1);
  session.getState().next();

  await activeCook.getState().clear();
  await startCook();
  expect(session.getState().operationId).not.toBe(firstCook);
  expect(session.getState()).toMatchObject({ stepIndex: 0, timers: {} });
  jest.advanceTimersByTime(60 * MINUTE);
  expect(onTimerEnded).not.toHaveBeenCalled();
});

it("resets when the cook signs out", async () => {
  await startCook();
  const session = createSession();
  session.getState().startTimer(1);
  activeCook.getState().leaveScope();
  expect(session.getState()).toMatchObject({ operationId: null, timers: {} });
  jest.advanceTimersByTime(60 * MINUTE);
  expect(onTimerEnded).not.toHaveBeenCalled();
});
