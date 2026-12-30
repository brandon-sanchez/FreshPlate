/** Where a finger last moved, and how fast, along one axis. */
export type FingerSpeed = {
  /** The last point, in points. */
  point: number;
  /** When it got there, in milliseconds. */
  time: number;
  /** Its speed there, in points per second. */
  speed: number;
};

// A finger that has not moved for this long has stopped.
const REST_MS = 60;

/** A finger that has just touched down. */
export function fingerDown(): FingerSpeed {
  "worklet";
  return { point: 0, time: performance.now(), speed: 0 };
}

/**
 * Returns the finger after a move to `point`. Mostly the latest move counts,
 * so a quick change of direction right before letting go is not averaged away.
 */
export function fingerMoved(last: FingerSpeed, point: number): FingerSpeed {
  "worklet";
  const time = performance.now();
  const elapsed = time - last.time;
  if (point === last.point || elapsed < 1) return last;
  const latest = ((point - last.point) / elapsed) * 1000;
  const speed = elapsed > REST_MS ? latest : latest * 0.7 + last.speed * 0.3;
  return { point, time, speed };
}

/** Returns the speed a finger lets go with: 0 once it has rested. */
export function fingerReleased(last: FingerSpeed): number {
  "worklet";
  return performance.now() - last.time > REST_MS ? 0 : last.speed;
}
