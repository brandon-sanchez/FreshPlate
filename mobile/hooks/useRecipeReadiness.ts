import { useQuery } from "@tanstack/react-query";
import { fetchCookReadiness } from "@/lib/cook-api";
import { useAuthStore } from "@/stores/auth";
import type { RecipeSuggestion } from "@/types/recipes";

/**
 * Returns whether a recipe can be cooked with the current stock, from
 * `POST /api/cook/readiness`, cached under
 * `['recipe-readiness', householdId, recipeId]`.
 *
 * Disabled while `recipe` is `null` or no one is signed in. Drops a recipe's
 * result as soon as it closes, so reopening it shows the loading state until
 * stock is checked again rather than a stale answer. A confirmed cook
 * invalidates `['recipe-readiness']`.
 *
 * @param recipe - The recipe to check, or `null` when none is shown.
 */
export function useRecipeReadiness(recipe: RecipeSuggestion | null) {
  const householdId = useAuthStore((state) => state.householdId);
  return useQuery({
    queryKey: ["recipe-readiness", householdId, recipe?.recipe_id],
    enabled: recipe !== null && householdId !== null,
    gcTime: 0,
    queryFn: () =>
      fetchCookReadiness({
        household_id: householdId!,
        recipe_id: recipe!.recipe_id,
        ingredients: recipe!.ingredients,
      }),
  });
}
