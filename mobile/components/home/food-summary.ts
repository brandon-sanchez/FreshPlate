import type { FoodRow } from "@/lib/foodRows";
import { formatAmount, type SubUnit } from "@/lib/amount";

/**
 * Returns a food's amount and where it is kept, such as "300 g · Fridge".
 *
 * @param subUnit - The food's count unit from `useFoodSubUnits`, or `null`.
 */
export function foodSummary(food: FoodRow, subUnit: SubUnit | null): string {
  const places = food.locations
    .map((place) => place.charAt(0).toUpperCase() + place.slice(1))
    .join(", ");
  return `${formatAmount(food.total, food.unit, food.isEstimate, subUnit)} · ${places}`;
}
