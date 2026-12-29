import { locationsOf, type FoodRow } from "@/lib/foodRows";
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
  const total = due.reduce((sum, lot) => sum + lot.quantity, 0);
  const isEstimate = due.some((lot) => lot.is_estimate);
  const places = locationsOf(due)
    .map((place) => place.charAt(0).toUpperCase() + place.slice(1))
    .join(", ");
  return `${formatAmount(total, food.unit, isEstimate, subUnit)} · ${places}`;
}
