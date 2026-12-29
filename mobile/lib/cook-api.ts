import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { CookEaters } from "@/lib/who-ate";
import type {
  ConfirmedCook,
  CookConfirmationRequest,
  CookPlan,
  CookPlanRequest,
  CookReadiness,
  CookReadinessRequest,
} from "@/types/cook";

/**
 * Returns the done-cooking checklist for a recipe, calling
 * `POST /api/cook/plan` with the session JWT. The backend reads the
 * household's current stock and converts each ingredient, and changes
 * nothing, so calling it again reloads stock.
 *
 * @throws {@link ApiError} with status 503 when the household's foods can't
 * be read.
 */
export async function fetchCookPlan(body: CookPlanRequest): Promise<CookPlan> {
  const response = await apiFetch<{ data: CookPlan }>("/api/cook/plan", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return response.data;
}

/**
 * Returns whether a recipe can be cooked with the household's current stock,
 * calling `POST /api/cook/readiness` with the session JWT. Changes nothing.
 *
 * @throws {@link ApiError} with status 503 when the household's foods or cook
 * history can't be read.
 */
export async function fetchCookReadiness(
  body: CookReadinessRequest,
): Promise<CookReadiness> {
  const response = await apiFetch<{ data: CookReadiness }>("/api/cook/readiness", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return response.data;
}

/**
 * Deducts a confirmed cook from the household's stock and records it,
 * calling `POST /api/cook/confirm` with the session JWT. Repeating a call
 * with the same operation id and body deducts once.
 *
 * @returns The confirmed cook, with the recorded cook event's id.
 *
 * @throws {@link ApiError} with status 409 and code `STOCK_CHANGED` when a
 * food has less stock than the checklist expected. Nothing was deducted then.
 * Status 409 `COOK_REJECTED` means the database refused the cook for another
 * reason, and 503 `COOK_UNAVAILABLE` means the backend can't reach it.
 */
export async function confirmCook(body: CookConfirmationRequest): Promise<ConfirmedCook> {
  const response = await apiFetch<{ data: ConfirmedCook }>("/api/cook/confirm", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return response.data;
}

/**
 * Returns the id of the household's cook recorded under `operationId`, or
 * `null` when it can't be read.
 */
export async function findCookEventId(
  householdId: string,
  operationId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("cook_events")
    .select("id")
    .eq("household_id", householdId)
    .eq("operation_id", operationId)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * Thrown when a request got no response, so it may or may not have been
 * applied. Retry it only when repeating the call is harmless.
 */
export class NoConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoConnectionError";
  }
}

/**
 * Replaces who ate a cook through the `set_cook_eaters` RPC. Repeating a
 * call stores the same list, so a failed call is safe to retry.
 *
 * @throws {@link NoConnectionError} when no response came back. The list may
 * have been saved anyway.
 * @throws The Supabase error when the server answers with an error. A refusal
 * such as `42501`, once the user has left the cook's household, keeps the
 * cook's earlier answer; a 5xx may have saved the list anyway.
 */
export async function setCookEaters(cookEventId: string, eaters: CookEaters): Promise<void> {
  const { error, status } = await supabase.rpc("set_cook_eaters", {
    p_cook_event_id: cookEventId,
    p_members: eaters.members,
    p_guest_servings: eaters.guest_servings,
  });
  if (!error) return;
  // supabase-js reports a fetch that never got a response as status 0.
  throw status === 0 ? new NoConnectionError(error.message) : error;
}
