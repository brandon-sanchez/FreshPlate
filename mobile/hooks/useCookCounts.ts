import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth";

/**
 * Returns how many times the household has cooked each recipe, by recipe id,
 * read from Supabase `cook_events` and cached under
 * `['cook-counts', householdId]`. Counts join on the recipe id, never the
 * title. A confirmed cook invalidates `['cook-counts']`.
 */
export function useCookCounts() {
  const householdId = useAuthStore((state) => state.householdId);
  return useQuery({
    queryKey: ["cook-counts", householdId],
    enabled: householdId !== null,
    queryFn: async (): Promise<Map<string, number>> => {
      const { data, error } = await supabase
        .from("cook_events")
        .select("recipe_id")
        .eq("household_id", householdId!);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const row of (data ?? []) as { recipe_id: unknown }[]) {
        if (typeof row.recipe_id !== "string") {
          throw new Error("Invalid cook event response");
        }
        counts.set(row.recipe_id, (counts.get(row.recipe_id) ?? 0) + 1);
      }
      return counts;
    },
  });
}
