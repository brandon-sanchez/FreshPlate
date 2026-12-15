import { apiFetch } from "@/lib/api";
import {
  RECIPE_PREFERENCE_KEYS,
  type RecipeFeedCard,
  type RecipeFeedResponse,
  type RecipeFeedRestoreResponse,
  type RecipeFeedSessionRequest,
  type RecipeFeedSteering,
  type RecipePreferences,
  type RecipeSuggestion,
} from "@/types/recipes";

export const RECIPE_FEED_PAGE_SIZE = 5;
/**
 * How long the app waits for a feed response. It is above the backend's
 * session and page budgets, which include generating each batch's photos,
 * by enough to cover a backend cold start. The app then receives the
 * server's own answer instead of aborting first.
 * `backend/tests/test_request_budgets.py` checks the gap.
 */
export const RECIPE_FEED_REQUEST_TIMEOUT_MS = 56_000;
/**
 * How long the app waits to read a feed back after a restart. It is above
 * the backend's restore budget plus a backend cold start, and short because
 * the Recipes tab shows a loading state until the read settles.
 */
export const RECIPE_FEED_RESTORE_TIMEOUT_MS = 10_000;

type RecipeFeedPageRequest = {
  sessionId: string;
  cursor: string;
  signal?: AbortSignal;
  /** Steers the batch the page generates. */
  steering?: RecipeFeedSteering;
};

/**
 * Starts a feed session and returns its first cards, each with its steps.
 * A card that arrives without steps is completed by
 * {@link withStepsReady} before the response resolves.
 */
export async function createRecipeFeedSession(
  request: RecipeFeedSessionRequest,
  signal?: AbortSignal,
): Promise<RecipeFeedResponse> {
  const response = await requestWithTimeout(signal, (requestSignal) =>
    apiFetch<RecipeFeedResponse>("/api/recipes/sessions", {
      method: "POST",
      body: JSON.stringify(request),
      signal: requestSignal,
    }),
  );
  return withStepsReady(response, signal);
}

export async function fetchRecipeFeedPage({
  sessionId,
  cursor,
  signal,
  steering,
}: RecipeFeedPageRequest): Promise<RecipeFeedResponse> {
  const response = await requestWithTimeout(signal, (requestSignal) =>
    apiFetch<RecipeFeedResponse>(
      `/api/recipes/sessions/${encodeURIComponent(sessionId)}/pages`,
      {
        method: "POST",
        body: JSON.stringify({
          cursor,
          limit: RECIPE_FEED_PAGE_SIZE,
          ...(steering && { steering }),
        }),
        signal: requestSignal,
      },
    ),
  );
  return withStepsReady(response, signal);
}

/**
 * Asks the backend to write one feed recipe's steps and returns the recipe.
 * Calls `POST /api/recipes/sessions/{id}/recipes/{recipe_id}/steps`, which
 * is safe to repeat: a recipe whose steps are ready comes back unchanged.
 *
 * @returns The recipe with `steps_status` `ready`, or `failed` or `pending`
 *   when the steps still could not be written.
 * @throws {@link ApiError} when the backend answers with an error status.
 *   Rejects with an abort error after
 *   {@link RECIPE_FEED_REQUEST_TIMEOUT_MS} or when `signal` aborts.
 */
export async function requestRecipeSteps(
  sessionId: string,
  recipeId: string,
  signal?: AbortSignal,
): Promise<RecipeSuggestion> {
  const response = await requestWithTimeout(signal, (requestSignal) =>
    apiFetch<{ data: RecipeSuggestion }>(
      `/api/recipes/sessions/${encodeURIComponent(sessionId)}/recipes/${encodeURIComponent(recipeId)}/steps`,
      { method: "POST", signal: requestSignal },
    ),
  );
  return response.data;
}

function hasSteps(recipe: RecipeSuggestion): boolean {
  return (recipe.steps_status ?? "ready") === "ready";
}

/**
 * Returns `response` holding only cards whose steps are ready, so every
 * screen can cook or save any card it is given. Each card that arrived
 * without steps gets one {@link requestRecipeSteps} call; a card whose steps
 * still aren't ready, or whose call fails, is left out.
 */
async function withStepsReady(
  response: RecipeFeedResponse,
  signal?: AbortSignal,
): Promise<RecipeFeedResponse> {
  const cards = response.data?.recipes;
  if (!cards || cards.every(hasSteps)) return response;
  const completed = await Promise.all(
    cards.map(async (card): Promise<RecipeFeedCard | null> => {
      if (hasSteps(card)) return card;
      try {
        const recipe = await requestRecipeSteps(
          response.data.session_id,
          card.recipe_id,
          signal,
        );
        return hasSteps(recipe) ? { ...recipe, image: card.image } : null;
      } catch (error) {
        if (signal?.aborted) throw error;
        return null;
      }
    }),
  );
  return {
    data: {
      ...response.data,
      recipes: completed.filter((card) => card !== null),
    },
  };
}

/** The restore response as sent, before its stored answers are checked. */
type StoredRecipeFeed = {
  data:
    | (Omit<NonNullable<RecipeFeedRestoreResponse["data"]>, "preferences"> & {
        preferences: Record<string, unknown>;
      })
    | null;
};

/**
 * Reads the caller's newest live feed session and its stored cards. The
 * backend only reads for this call: it never generates recipes or photos.
 * Stored answers that aren't {@link RecipePreferences} are left out, and so
 * are stored cards whose steps aren't ready.
 *
 * @throws {@link ApiError} when the backend answers with an error status,
 *   such as 503 `RECIPE_FEED_UNAVAILABLE`. Rejects with an abort error after
 *   {@link RECIPE_FEED_RESTORE_TIMEOUT_MS} or when `signal` aborts.
 */
export async function fetchLatestRecipeFeed(
  signal?: AbortSignal,
): Promise<RecipeFeedRestoreResponse> {
  const response = await requestWithTimeout(
    signal,
    (requestSignal) =>
      apiFetch<StoredRecipeFeed>("/api/recipes/sessions/latest", {
        signal: requestSignal,
      }),
    RECIPE_FEED_RESTORE_TIMEOUT_MS,
  );
  if (!response.data) return { data: null };
  const { preferences, ...data } = response.data;
  return {
    data: {
      ...data,
      recipes: data.recipes.filter(hasSteps),
      preferences: knownPreferences(preferences),
    },
  };
}

function knownPreferences(stored: Record<string, unknown>): RecipePreferences {
  const preferences: RecipePreferences = {};
  for (const key of RECIPE_PREFERENCE_KEYS) {
    const value = stored[key];
    if (typeof value === "string") preferences[key] = value;
  }
  return preferences;
}

async function requestWithTimeout<T>(
  parentSignal: AbortSignal | undefined,
  request: (signal: AbortSignal) => Promise<T>,
  timeoutMs = RECIPE_FEED_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortParent = () => controller.abort();
  // An abort listener never fires for a signal that is already aborted,
  // so an aborted caller must cancel the request before it starts.
  if (parentSignal?.aborted) {
    controller.abort();
  } else {
    parentSignal?.addEventListener("abort", abortParent, { once: true });
  }

  try {
    return await request(controller.signal);
  } finally {
    clearTimeout(timeout);
    parentSignal?.removeEventListener("abort", abortParent);
  }
}
