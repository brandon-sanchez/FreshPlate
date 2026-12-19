import { useMutation } from "@tanstack/react-query";
import { setCookEaters } from "@/lib/cook-api";
import type { CookEaters } from "@/lib/who-ate";

type SetCookEatersInput = {
  /** The confirmed cook's event id. */
  cookEventId: string;
  /** Who ate it; replaces the eaters already recorded. */
  eaters: CookEaters;
};

/**
 * Returns a mutation that records who ate a confirmed cook through the
 * `set_cook_eaters` RPC. Repeating it with the same input is safe. It
 * invalidates no queries and shows no toast, so the caller shows any error.
 */
export function useSetCookEaters() {
  return useMutation({
    mutationFn: ({ cookEventId, eaters }: SetCookEatersInput) => setCookEaters(cookEventId, eaters),
  });
}
