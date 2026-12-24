import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchFoodImage } from "@/lib/image-api";
import { imageQueryPolicy } from "@/lib/image-query";

/**
 * Returns the generated thumbnail for a household food.
 *
 * Reads `POST /api/images/foods/{foodId}` under the query key
 * `['food-image', foodId]`, so an inventory row, an add-form suggestion and
 * a recipe ingredient that draw on one food share a single result. A
 * lookup without generation uses `['food-image', foodId, 'stored']`, so its
 * miss never stands in for a request that may generate. A `ready` result
 * from a request that may generate is also written to the stored key, so
 * stored-only views show the photo without asking again.
 * Freshness, polling and retries follow {@link imageQueryPolicy}. On an
 * error the view shows its placeholder.
 *
 * @param foodId - The food's id, or `null` for water or another ingredient
 * that uses no food. `null` never makes a request.
 * @param options - Query options.
 * @param options.enabled - `false` defers the request until the view is on
 * screen, since the first request for an ingredient may start a paid
 * generation. Defaults to `true`.
 * @param options.generate - `false` shows only a stored thumbnail and never
 * starts a generation. Defaults to `true`.
 */
export function useFoodImage(
  foodId: string | null,
  { enabled = true, generate = true }: { enabled?: boolean; generate?: boolean } = {},
) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: foodImageKey(foodId, generate),
    queryFn:
      foodId === null
        ? skipToken
        : async ({ signal }) => {
            const result = await fetchFoodImage(foodId, signal, { generate });
            if (generate && result.status === "ready") {
              queryClient.setQueryData(foodImageKey(foodId, false), result);
            }
            return result;
          },
    enabled,
    ...imageQueryPolicy,
  });
}

function foodImageKey(foodId: string | null, generate: boolean) {
  return generate ? ["food-image", foodId] : ["food-image", foodId, "stored"];
}
