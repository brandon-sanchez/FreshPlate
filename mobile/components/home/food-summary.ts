import type { InventoryItem } from "@/hooks/useInventoryItems";
import { expiredLots, locationsOf, type FoodRow } from "@/lib/foodRows";
import { formatAmount, type SubUnit } from "@/lib/amount";

/**
 * Returns the amount of a food's {@link FoodRow.countedLots} and where they
 * are kept, such as "300 g · Fridge".
 *
 * @param subUnit - The food's count unit from `useFoodSubUnits`, or `null`.
 */
export function foodSummary(food: FoodRow, subUnit: SubUnit | null): string {
  return lotsSummary(food.countedLots, food.unit, subUnit);
}

/**
 * Returns the amount and places of only a food's expired lots, such as
 * "200 g · Freezer", even when the food also has unexpired lots.
 *
 * @param subUnit - The food's count unit from `useFoodSubUnits`, or `null`.
 */
export function expiredSummary(food: FoodRow, subUnit: SubUnit | null): string {
  return lotsSummary(
    expiredLots(food.lots).map((drawn) => drawn.lot),
    food.unit,
    subUnit,
  );
}

function lotsSummary(lots: InventoryItem[], unit: string, subUnit: SubUnit | null): string {
  const total = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const isEstimate = lots.some((lot) => lot.is_estimate);
  const places = locationsOf(lots)
    .map((place) => place.charAt(0).toUpperCase() + place.slice(1))
    .join(", ");
  return `${formatAmount(total, unit, isEstimate, subUnit)} · ${places}`;
}
