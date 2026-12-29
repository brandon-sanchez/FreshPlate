import { apiFetch } from "@/lib/api";
import type { ImageResult, ImageResponse } from "@/types/images";

/**
 * Returns the generated photo for a recipe in the caller's feed or saved
 * recipes, calling `POST /api/images/recipes/{recipeId}` with the session JWT.
 *
 * The first request for a feed recipe may start one paid generation and
 * wait for it, so the call can take up to about two minutes. Aborting the
 * call does not cancel the generation on the server. A later call returns
 * the finished image.
 *
 * @throws {@link ApiError} with status 404 when the caller cannot see the
 * recipe, and 503 when the image service is unreachable.
 */
export async function fetchRecipeImage(
  recipeId: string,
  signal?: AbortSignal,
): Promise<ImageResult> {
  const response = await apiFetch<ImageResponse>(
    `/api/images/recipes/${encodeURIComponent(recipeId)}`,
    { method: "POST", signal },
  );
  return response.data;
}

/**
 * Returns the thumbnail for a food in one of the caller's households,
 * calling `POST /api/images/foods/{foodId}` with the session JWT.
 *
 * Foods with the same profile or normalized name share one thumbnail, so
 * only the first request for an ingredient may start a paid generation and
 * wait for it. Aborting the call does not cancel that generation.
 *
 * @throws {@link ApiError} with status 404 when the food is not in the
 * caller's households, and 503 when the image service is unreachable.
 */
export async function fetchFoodImage(
  foodId: string,
  signal?: AbortSignal,
  {
    generate = true,
  }: {
    /**
     * `false` only looks up a stored thumbnail and never starts a generation;
     * a miss returns `unavailable` with reason `disabled`. Defaults to `true`.
     */
    generate?: boolean;
  } = {},
): Promise<ImageResult> {
  const query = generate ? "" : "?generate=false";
  const response = await apiFetch<ImageResponse>(
    `/api/images/foods/${encodeURIComponent(foodId)}${query}`,
    { method: "POST", signal },
  );
  return response.data;
}

/**
 * Returns the picture of a spice or staple in one of the caller's households,
 * calling `POST /api/images/basics/{basicId}` with the session JWT.
 *
 * Foods and basics with the same name share one picture, so only the first
 * request for a name may start a paid generation and wait for it. Aborting the
 * call does not cancel that generation.
 *
 * @throws {@link ApiError} with status 404 when the item is not in the
 * caller's households, and 503 when the image service is unreachable.
 */
export async function fetchKitchenBasicImage(
  basicId: string,
  signal?: AbortSignal,
): Promise<ImageResult> {
  const response = await apiFetch<ImageResponse>(
    `/api/images/basics/${encodeURIComponent(basicId)}`,
    { method: "POST", signal },
  );
  return response.data;
}
