const lightColors = {
  bg: "#F5F3EE",
  surface: "#FFFFFF",
  surfaceAlt: "#EDEAE2",
  text: "#1B1F1C",
  textMuted: "#6A6F68",
  textSubtle: "#9A9E96",
  border: "#E2DED4",
  accent: "#2F5D4A",
  accentSoft: "#DCE8DE",
  accentInk: "#FFFFFF",
  /** `accent` at 60 percent, for the halo around a just-added item's card. */
  accentHalo: "rgba(47,93,74,0.6)",
  warn: "#C87A2C",
  crit: "#B84438",
  ok: "#5B8A6A",
  /** Hairline edge on photos so a light photo does not bleed into a light card. */
  photoOutline: "rgba(0,0,0,0.08)",
} as const;

const darkColors = {
  bg: "#141613",
  surface: "#1C1F1B",
  surfaceAlt: "#232621",
  text: "#EFEDE6",
  textMuted: "#9A9E96",
  textSubtle: "#6A6F68",
  border: "#2E3230",
  accent: "#7EB49A",
  accentSoft: "#243029",
  accentInk: "#0F1210",
  accentHalo: "rgba(126,180,154,0.6)",
  warn: "#E09A5A",
  crit: "#E27B72",
  ok: "#7EB49A",
  photoOutline: "rgba(255,255,255,0.1)",
} as const;

/** The color token names and values for one color scheme. */
export type ColorTokens = typeof lightColors;

/** Color tokens for the light and dark schemes, keyed like `useColorScheme()`. */
export const colors = {
  light: lightColors,
  dark: darkColors,
} as const;

/** Font families for display headings, body text and emphasized body text. */
export const fonts = {
  display: "Fraunces_500Medium",
  body: "Inter_400Regular",
  bodyStrong: "Inter_600SemiBold",
} as const;

/** Spacing scale in density-independent pixels. */
export const spacing = {
  rowPad: 14,
  cardPad: 18,
  gap: 12,
  listGap: 10,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/**
 * The type scale, in points. Nothing is smaller than `caption`, the 12 pt
 * floor in `DESIGN.md`. Pair a size with the `lineHeight` step of the same
 * name when the text can wrap.
 *
 * - `caption`: uppercase section labels, badges, timestamps.
 * - `label`: secondary and muted text, chips, small buttons.
 * - `callout`: compact primary text in dense rows, sheets and forms.
 * - `body`: primary text, item names, buttons.
 * - `heading`: section headers, sheet titles, empty and error state titles.
 * - `title`: detail screen titles, card titles.
 * - `largeTitle`: tab screen titles.
 * - `display`: the Home greeting and full-screen prompts.
 */
export const fontSize = {
  caption: 12,
  label: 13,
  callout: 14,
  body: 15,
  heading: 17,
  title: 22,
  largeTitle: 28,
  display: 32,
} as const;

/** Line heights in points, one per {@link fontSize} step. */
export const lineHeight = {
  caption: 16,
  label: 18,
  callout: 19,
  body: 21,
  heading: 22,
  title: 27,
  largeTitle: 33,
  display: 39,
} as const;

/**
 * Corner radii, in points. `lg` is the card radius. `pill` rounds any box
 * into a capsule or, when square, a circle.
 */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

/** The one card treatment: a soft shadow and no border, per `DESIGN.md`. */
export const card = {
  borderRadius: radius.lg,
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.04,
  shadowRadius: 16,
  elevation: 2,
} as const;

/**
 * The glow on a just-added item's card: a ring at the card's edge and a soft
 * halo around it, in points. `peakOpacity` applies to both. `GLOW_FADE` in
 * `lib/motion.ts` times it.
 */
export const newItemGlow = {
  ringWidth: 1.5,
  halo: { offsetX: 0, offsetY: 0, blurRadius: 10, spreadDistance: 1 },
  peakOpacity: { light: 0.5, dark: 0.42 },
} as const;

/**
 * How urgent a food's expiration is:
 * - `crit`: one day or less, or expired.
 * - `warn`: two to five days.
 * - `ok`: more than five days.
 */
export type UrgencyLevel = "crit" | "warn" | "ok";

/** A food's expiration urgency, as {@link getUrgency} computes it. */
export interface UrgencyInfo {
  level: UrgencyLevel;
  /** Time left for display, such as "Today", "1 day" or "Expired". */
  label: string;
  /** Days left over 14, clamped to 0-1, so 1 means two weeks or more. */
  progress: number;
}

/**
 * Returns the urgency of a food that expires in `daysUntilExpiration` days,
 * negative once expired.
 */
export function getUrgency(daysUntilExpiration: number): UrgencyInfo {

  //assign level of urgency
  let level: UrgencyLevel
  if (daysUntilExpiration <= 1) {
    level = "crit";
  } else if (daysUntilExpiration <= 5 &&daysUntilExpiration >= 2) {
    level = "warn"
  } else {
    level = "ok"
  }

  // assign label
  let label: string;
  if (daysUntilExpiration < 0) {
    label = "Expired"
  } else if (daysUntilExpiration === 0) {
    label = "Today"
  } else if (daysUntilExpiration === 1) {
    label = "1 day"
  } else {
    label = `${daysUntilExpiration} days`;
  }

  //Calculate progress
  const progress = Math.max(0, Math.min(1, daysUntilExpiration / 14))

  return {level, label, progress}
}
