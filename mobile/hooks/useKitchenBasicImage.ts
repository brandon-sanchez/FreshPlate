import { useQuery } from "@tanstack/react-query";
import { useSavedOnHandNames } from "@/hooks/useKitchenBasicsList";
import { fetchKitchenBasicImage } from "@/lib/image-api";
import { imageQueryPolicy } from "@/lib/image-query";
import type { KitchenBasic } from "@/lib/kitchen-basics";

/**
 * Returns the generated picture of a spice or staple.
 *
 * Reads `POST /api/images/basics/{basicId}` under the query key
 * `['basic-image', basicId, name]`, so a renamed item gets the picture of its
 * new name. It waits until the item is saved as on hand under that name.
 * Freshness, polling and retries follow {@link imageQueryPolicy}.
 */
export function useKitchenBasicImage(
  { id, name }: Pick<KitchenBasic, "id" | "name">,
  {
    enabled,
  }: {
    /**
     * `false` defers the request until the picture is on screen, since the
     * first request for a name may start a paid generation.
     */
    enabled: boolean;
  },
) {
  const isSavedOnHand = useSavedOnHandNames()?.[id] === name;
  return useQuery({
    queryKey: ["basic-image", id, name] as const,
    queryFn: ({ signal }) => fetchKitchenBasicImage(id, signal),
    enabled: enabled && isSavedOnHand,
    ...imageQueryPolicy,
  });
}
