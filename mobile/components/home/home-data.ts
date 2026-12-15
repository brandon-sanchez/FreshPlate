import { useMemo } from "react";
import type { QueryStatus } from "@tanstack/react-query";
import { useInventoryItems } from "@/hooks/useInventoryItems";
import { stackLots, type FoodRow } from "@/lib/foodRows";

/** How many days ahead a food counts as one to use soon. */
export const USE_SOON_DAYS = 2;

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
     * The foods with nothing expired whose soonest lot expires today or within
     * {@link USE_SOON_DAYS} days, soonest first.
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
        useSoon: foods.filter(isUseSoon),
        refetch: () => void refetch(),
      },
    };
  }, [data, status, refetch]);
}

function isUseSoon(food: FoodRow): boolean {
  return (
    food.expiredLots === 0 &&
    food.days !== null &&
    food.days >= 0 &&
    food.days <= USE_SOON_DAYS
  );
}
