import {
  Archive,
  CircleQuestionMark,
  Coffee,
  Droplet,
  Inbox,
  Leaf,
  type LucideIcon,
  Pipette,
  Snowflake,
  Square,
  Star,
  Utensils,
} from "lucide-react-native";

// Mirrors the icon names seeded into `food_categories.icon`, which predate Lucide.
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  leaf: Leaf,
  tint: Droplet,
  cutlery: Utensils,
  "snowflake-o": Snowflake,
  square: Square,
  archive: Archive,
  eyedropper: Pipette,
  "star-o": Star,
  coffee: Coffee,
  inbox: Inbox,
  "question-circle-o": CircleQuestionMark,
};

/**
 * Returns the Lucide icon for a food category's stored icon name.
 *
 * @param name - The category's `icon` column. `null`, `undefined` and unknown
 *   names fall back to the produce leaf.
 */
export function categoryIcon(name: string | null | undefined): LucideIcon {
  return (name && CATEGORY_ICONS[name]) || Leaf;
}
