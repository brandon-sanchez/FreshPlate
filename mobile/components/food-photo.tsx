import type { ComponentProps } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import GeneratedPhoto from "@/components/generated-photo";
import { useFoodImage } from "@/hooks/useFoodImage";
import { useTheme } from "@/hooks/useTheme";

type IconName = ComponentProps<typeof FontAwesome>["name"];

// The placeholder icon as a fraction of the tile's side, so a 48 pt
// inventory tile gets a 22 pt icon.
const ICON_RATIO = 0.46;
const MAX_ICON_SIZE = 64;

/** The tile's corner radius as a fraction of its side: 12 pt corners on a 48 pt tile. */
export const FOOD_PHOTO_RADIUS_RATIO = 0.25;

/** Side of the photo tile in the header of the food and batch screens, in points. */
export const FOOD_HEADER_PHOTO_SIZE = 72;

type FoodPhotoProps = {
  /**
   * The food the thumbnail shows. Foods with the same profile or name share
   * one image. `null`, for water or another ingredient that uses no food,
   * always shows the placeholder.
   */
  foodId: string | null;
  /** Width of the tile, in points. */
  size: number;
  /** Height of the tile, in points. Defaults to `size`, for a square tile. */
  height?: number;
  /**
   * FontAwesome icon for the placeholder, usually the food's category icon.
   * `null` or missing shows a leaf.
   */
  icon?: string | null;
  /**
   * Whether to request the thumbnail. The first request for an ingredient
   * may start a paid generation, so pass `false` for a tile that is not on
   * screen yet.
   */
  enabled: boolean;
  /**
   * Whether a missing thumbnail may be generated. `false` shows only a
   * stored thumbnail, for screens that must make no paid call. Defaults to
   * `true`.
   */
  generate?: boolean;
  /** Extra tile styles, such as margins or a different corner radius. */
  style?: StyleProp<ViewStyle>;
};

/**
 * Shows the generated thumbnail of a food as a rounded tile, with
 * its category icon as the placeholder while it loads and whenever it is
 * not available.
 *
 * The thumbnail is decorative: every caller shows the food's name beside
 * it, so screen readers skip it. Reads {@link useFoodImage}. Text beside the
 * tile renders without waiting for it.
 */
export default function FoodPhoto({
  foodId,
  size,
  height = size,
  icon,
  enabled,
  generate = true,
  style,
}: FoodPhotoProps) {
  const { colors } = useTheme();
  const image = useFoodImage(foodId, { enabled, generate });

  return (
    <GeneratedPhoto
      image={image}
      placeholder={
        <FontAwesome
          name={(icon ?? "leaf") as IconName}
          size={Math.min(MAX_ICON_SIZE, Math.round(size * ICON_RATIO))}
          color={colors.textMuted}
        />
      }
      testIDPrefix="food-photo"
      style={[
        {
          width: size,
          height,
          borderRadius: size * FOOD_PHOTO_RADIUS_RATIO,
          backgroundColor: colors.surfaceAlt,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.photoOutline,
        },
        style,
      ]}
    />
  );
}
