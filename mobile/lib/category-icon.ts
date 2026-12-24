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
  Star,
  Utensils,
  Wheat,
} from "lucide-react-native";

const LUCIDE_BY_FONT_AWESOME_NAME: Record<string, LucideIcon> = {
  leaf: Leaf,
  tint: Droplet,
  cutlery: Utensils,
  "snowflake-o": Snowflake,
  square: Wheat,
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
  return (name && LUCIDE_BY_FONT_AWESOME_NAME[name]) || Leaf;
}
