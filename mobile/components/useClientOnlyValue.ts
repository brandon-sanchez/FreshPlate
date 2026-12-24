/** Returns `client`, because native builds have no server rendering. */
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  return client;
}
