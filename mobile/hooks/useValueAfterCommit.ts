import { useEffect, useState } from "react";

/**
 * Returns `value` one commit late: after a change, one commit still shows the
 * earlier value, then the component renders again with the changed one.
 */
export function useValueAfterCommit<T>(value: T): T {
  const [committed, setCommitted] = useState(value);
  useEffect(() => setCommitted(value), [value]);
  return committed;
}
