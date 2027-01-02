import type { InventoryItem } from "@/hooks/useInventoryItems";
import { expiredLots, locationsOf, type FoodRow } from "@/lib/foodRows";
import { daysUntilExpiration, isDueSoon } from "@/lib/expiry";
import { formatAmount, type SubUnit } from "@/lib/amount";

/**
 * Returns the amount and places of a food's lots that are {@link isDueSoon},
 * such as "300 g · Fridge".
 *
 * @param subUnit - The food's count unit from `useFoodSubUnits`, or `null`.
 */
export function dueSoonSummary(food: FoodRow, subUnit: SubUnit | null): string {
  const due = food.lots.filter((lot) => isDueSoon(daysUntilExpiration(lot.expiration_date)));
  return lotsSummary(due, food.unit, subUnit);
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
