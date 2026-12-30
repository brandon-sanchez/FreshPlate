const IPHONE_UI_TAB_BAR_HEIGHT = 49;

/**
 * Returns how far the top edge of the system tab bar sits above the bottom of
 * the screen, in points, so content can clear it.
 *
 * @param bottomInset - The bottom safe-area inset in points.
 */
export function tabBarTop(bottomInset: number) {
  return bottomInset + IPHONE_UI_TAB_BAR_HEIGHT;
}
