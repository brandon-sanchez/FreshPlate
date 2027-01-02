import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth";
import { hasReadableCookbookFields, isRecipeStep } from "@/lib/recipe-shape";
import type { RecipeSuggestion } from "@/types/recipes";

/** A `saved_recipes` row: a recipe snapshot in the household cookbook. */
export type SavedRecipe = {
  id: string;
  household_id: string;
  recipe_id: string;
  recipe: RecipeSuggestion;
  saved_by: string;
  created_at: string;
};

function isSavedRecipe(value: unknown): value is SavedRecipe {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.household_id === "string" &&
    typeof row.recipe_id === "string" && typeof row.saved_by === "string" &&
    typeof row.created_at === "string" && isRecipeSuggestion(row.recipe);
}

function isRecipeSuggestion(value: unknown): value is RecipeSuggestion {
  if (!value || typeof value !== "object") return false;
  const recipe = value as Record<string, unknown>;
  if (typeof recipe.recipe_id !== "string" || typeof recipe.title !== "string" ||
    !Number.isFinite(recipe.cook_time_minutes) || !Number.isFinite(recipe.servings) ||
    !Number.isFinite(recipe.match_percent) || !Array.isArray(recipe.ingredients) ||
    !Array.isArray(recipe.steps) || !Array.isArray(recipe.saves_expiring)) return false;
  return recipe.ingredients.every((item) => {
    if (!item || typeof item !== "object") return false;
    const ingredient = item as Record<string, unknown>;
    return typeof ingredient.name === "string" &&
      (ingredient.inventory_item_id === null || typeof ingredient.inventory_item_id === "string") &&
      Number.isFinite(ingredient.use_amount) && typeof ingredient.unit === "string";
  }) && recipe.steps.every(isRecipeStep) && hasReadableCookbookFields(recipe) &&
    recipe.saves_expiring.every((item) => typeof item === "string");
}

function savedRecipesKey(householdId: string | null) {
  return ["saved-recipes", householdId] as const;
}

/**
 * Returns the household cookbook from Supabase `saved_recipes`, cached under
 * `['saved-recipes', householdId]`, with `savedIds` for quick lookups and
 * `toggle` to save or remove a recipe.
 *
 * `toggle` updates the cache before the request, so `savedIds` flips on the
 * next render and the bookmark animates without waiting for the network. A
 * failed request undoes that change and rejects, and `toggle` also rejects
 * when no one is signed in. Either way the query refetches in the background.
 * Concurrent identical toggles share one request.
 */
export function useSavedRecipes() {
  const householdId = useAuthStore((state) => state.householdId);
  const queryClient = useQueryClient();
  const inflightToggles = useRef(new Map<string, Promise<void>>());
  const query = useQuery({
    queryKey: savedRecipesKey(householdId),
    enabled: !!householdId,
    queryFn: async (): Promise<SavedRecipe[]> => {
      if (!householdId) return [];
      const { data, error } = await supabase
        .from("saved_recipes")
        .select("id, household_id, recipe_id, recipe, saved_by, created_at")
        .eq("household_id", householdId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows: unknown[] = data ?? [];
      const validated = rows.filter(
        (row): row is SavedRecipe =>
          isSavedRecipe(row) && row.recipe.recipe_id === row.recipe_id,
      );
      if (validated.length !== rows.length) throw new Error("Invalid saved recipe response");
      return validated;
    },
  });

  const toggle = useMutation({
    mutationFn: async ({ recipe, saved, householdId: targetHouseholdId, userId }: { recipe: RecipeSuggestion; saved: boolean; householdId: string; userId: string }) => {
      if (saved) {
        const { error } = await supabase.from("saved_recipes").delete()
          .eq("household_id", targetHouseholdId).eq("recipe_id", recipe.recipe_id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("saved_recipes").insert({
          household_id: targetHouseholdId, recipe_id: recipe.recipe_id, recipe, saved_by: userId,
        });
        if (error) throw error;
      }
    },
    onMutate: async ({ recipe, saved, householdId: targetHouseholdId, userId }) => {
      const key = savedRecipesKey(targetHouseholdId);
      await queryClient.cancelQueries({ queryKey: key });
      const removed = queryClient
        .getQueryData<SavedRecipe[]>(key)
        ?.find((row) => row.recipe_id === recipe.recipe_id);
      queryClient.setQueryData<SavedRecipe[]>(key, (rows = []) =>
        saved
          ? rows.filter((row) => row.recipe_id !== recipe.recipe_id)
          : [
              {
                id: `pending-${recipe.recipe_id}`,
                household_id: targetHouseholdId,
                recipe_id: recipe.recipe_id,
                recipe,
                saved_by: userId,
                created_at: new Date().toISOString(),
              },
              ...rows,
            ],
      );
      return { removed };
    },
    // Undoes only this toggle's row. A snapshot of the whole list could be
    // missing (the list never loaded) or older than another toggle's change.
    onError: (_error, { recipe, saved, householdId: targetHouseholdId }, context) => {
      queryClient.setQueryData<SavedRecipe[]>(savedRecipesKey(targetHouseholdId), (rows = []) => {
        const others = rows.filter((row) => row.recipe_id !== recipe.recipe_id);
        return saved && context?.removed ? [context.removed, ...others] : others;
      });
    },
    // Not awaited, so a failure reaches the caller without waiting for the
    // refetch and its retry.
    onSettled: (_data, _error, { householdId: targetHouseholdId }) => {
      void queryClient.invalidateQueries({ queryKey: savedRecipesKey(targetHouseholdId) });
    },
  });

  const savedIds = new Set((query.data ?? []).map((item) => item.recipe_id));
  const toggleSaved = ({ recipe, saved }: { recipe: RecipeSuggestion; saved: boolean }) => {
    const targetHouseholdId = useAuthStore.getState().householdId;
    const userId = useAuthStore.getState().user?.id;
    if (!targetHouseholdId || !userId) {
      toggle.reset();
      return Promise.reject(new Error("not signed in"));
    }
    const key = `${targetHouseholdId}:${recipe.recipe_id}:${saved ? "remove" : "save"}`;
    const existing = inflightToggles.current.get(key);
    if (existing) return existing;
    const request = toggle.mutateAsync({ recipe, saved, householdId: targetHouseholdId, userId });
    inflightToggles.current.set(key, request);
    request.then(
      () => { if (inflightToggles.current.get(key) === request) inflightToggles.current.delete(key); },
      () => { if (inflightToggles.current.get(key) === request) inflightToggles.current.delete(key); },
    );
    return request;
  };
  return { ...query, savedIds, toggle: toggleSaved, isToggling: toggle.isPending, toggleError: toggle.error };
}
