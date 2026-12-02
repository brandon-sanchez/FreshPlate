import { act, renderHook } from "@testing-library/react-native";
import { useRegroup } from "@/hooks/useRegroup";

const FRAME_MS = 16;

// The hook times the fade with performance.now(). On the real clock a busy
// machine can stretch a few frames past the fade, so the tests own the clock.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function frames(count: number) {
  for (let frame = 0; frame < count; frame++) {
    act(() => jest.advanceTimersByTime(FRAME_MS));
  }
}

function setup() {
  const hide = jest.fn();
  const show = jest.fn();
  const onHidden = jest.fn();
  const hook = renderHook(() => useRegroup({ hide, show, onHidden, fillTo: 12 }));
  return { hide, show, onHidden, result: hook.result };
}

it("keeps the rows until they fade out, then applies the new grouping and shows it", () => {
  const { hide, show, onHidden, result } = setup();
  const apply = jest.fn();
  expect(result.current.rowCap).toBeNull();

  act(() => result.current.regroup(0, 2, apply));
  expect(hide).toHaveBeenCalledWith(1);
  frames(3);
  expect(result.current.rowCap).toBeNull();
  expect(onHidden).not.toHaveBeenCalled();

  frames(40);

  expect(onHidden).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(onHidden.mock.invocationCallOrder[0]).toBeLessThan(apply.mock.invocationCallOrder[0]);
  expect(show).toHaveBeenCalledWith(1);
  expect(result.current.rowCap).toBeNull();
});

it("applies only the last of several quick regroups", () => {
  const { show, result } = setup();
  const first = jest.fn();
  const second = jest.fn();

  act(() => result.current.regroup(0, 1, first));
  act(() => result.current.regroup(1, 0, second));
  frames(40);

  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
  expect(show).toHaveBeenLastCalledWith(-1);
  expect(result.current.rowCap).toBeNull();
});

it("finishes a regroup that starts while the last one is still filling in", () => {
  const { result } = setup();
  const first = jest.fn();
  const second = jest.fn();

  act(() => result.current.regroup(0, 1, first));
  for (let frame = 0; frame < 40 && result.current.rowCap !== 4; frame++) frames(1);
  act(() => result.current.regroup(1, 2, second));
  frames(40);

  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
  expect(result.current.rowCap).toBeNull();
});
