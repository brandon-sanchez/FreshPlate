import { useMemo } from "react";
import type { QueryStatus } from "@tanstack/react-query";
import { useInventoryItems } from "@/hooks/useInventoryItems";
import { isDueSoon } from "@/lib/expiry";
import { stackLots, type FoodRow } from "@/lib/foodRows";

/**
 * Everything Home's cards read, loaded once per screen. Every field comes from
 * stored data, so opening Home never starts a paid AI call.
 */
export type HomeData = {
  kitchen: {
    status: QueryStatus;
    /** One row per food, merged across its lots. Empty until loaded. */
    foods: FoodRow[];
    /** The foods with at least one expired lot. */
    expired: FoodRow[];
    /**
     * The foods with a lot that {@link isDueSoon}, soonest first. A food can
     * appear in both this list and `expired`.
     */
    useSoon: FoodRow[];
    refetch: () => void;
  };
};

/**
 * Loads {@link HomeData}. Reads the household inventory through
 * `useInventoryItems`, under its `['inventory', householdId]` key.
 */
export function useHomeData(): HomeData {
  const { data, status, refetch } = useInventoryItems();
  return useMemo(() => {
    const foods = stackLots(data ?? []);
    return {
      kitchen: {
        status,
        foods,
        expired: foods.filter((food) => food.expiredLots > 0),
        useSoon: foods.filter((food) => isDueSoon(food.days)),
        refetch: () => void refetch(),
      },
    };
  }, [data, status, refetch]);
}
