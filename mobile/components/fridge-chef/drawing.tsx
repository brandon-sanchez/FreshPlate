import { memo } from "react";
import { SvgXml } from "react-native-svg";

/** One flat drawing, measured in its own grid units. */
export type Drawing = {
  /** The area the drawing fills, as x, y, width and height in grid units. */
  box: readonly [x: number, y: number, width: number, height: number];
  /** SVG elements, without the surrounding `svg` tag. */
  svg: string;
};

type ArtworkProps = {
  drawing: Drawing;
  /** Points per grid unit. */
  scale: number;
};

/** Renders a drawing at its own size. Screen readers skip it. */
export const Artwork = memo(function Artwork({ drawing, scale }: ArtworkProps) {
  const [x, y, width, height] = drawing.box;
  return (
    <SvgXml
      xml={`<svg viewBox="${x} ${y} ${width} ${height}">${drawing.svg}</svg>`}
      width={width * scale}
      height={height * scale}
      accessible={false}
    />
  );
});
