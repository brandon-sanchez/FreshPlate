import type { RefObject } from "react";
import type { ViewInstance } from "react-native";
import type { SceneFrame } from "@/components/fridge-chef/kitchen-scene";
import { radius } from "@/constants/theme";
import type { PhotoFrame } from "@/lib/serve-motion";

/** Where the first card's photo usually is, until it has been measured. */
export const DEFAULT_PHOTO: PhotoFrame = {
  x: 24,
  y: 236,
  width: 342,
  height: 136,
  corner: radius.xl,
};

/**
 * Measures a recipe card's photo in the scene's design points. Does not call
 * back when the photo isn't on screen.
 */
export function measurePhotoFrame(
  photoRef: RefObject<ViewInstance | null> | undefined,
  { left, top, scale }: SceneFrame,
  onMeasured: (place: PhotoFrame) => void,
) {
  photoRef?.current?.measureInWindow((x, y, width, height) => {
    if (width === 0) return;
    onMeasured({
      x: (x - left) / scale,
      y: (y - top) / scale,
      width: width / scale,
      height: height / scale,
      corner: radius.xl / scale,
    });
  });
}
