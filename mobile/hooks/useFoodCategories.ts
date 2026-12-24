import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { StorageLocation } from "@/types/inventory";

export type { StorageLocation };

/**
 * A `food_categories` row: a food category and its shelf life in days for
 * each storage location. A `null` shelf life means that storage isn't
 * recommended.
 */
export type FoodCategory = {
  id: string;
  name: string;
  default_shelf_life_days: number | null;
  icon: string | null;
  fridge_days: number | null;
  freezer_days: number | null;
  pantry_days: number | null;
};

/** Returns every Supabase `food_categories` row under the query key `['food_categories']`. */
export function useFoodCategories() {
  return useQuery({
    queryKey: ["food_categories"],
    queryFn: async (): Promise<FoodCategory[]> => {
      const { data, error } = await supabase
        .from("food_categories")
        .select(
          "id, name, default_shelf_life_days, icon, fridge_days, freezer_days, pantry_days",
        );

      if (error) throw error;

      return data;
    },
  });
}

/**
 * Looks up the USDA-default shelf life for a (category, storage) pair. Returns null
 * when the combination isn't recommended (e.g., raw meat in pantry).
 */
export function shelfLifeFor(
  category: FoodCategory | null | undefined,
  storage: StorageLocation,
): number | null {
  if (!category) return null;
  if (storage === "fridge") return category.fridge_days;
  if (storage === "freezer") return category.freezer_days;
  return category.pantry_days;
}
