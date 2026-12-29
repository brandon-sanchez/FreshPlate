import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { fontSize, spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";

/** The space between Home's content and the screen edges, in points. */
export const SCREEN_INSET = spacing.lg;
const HOME_RAIL_GAP = 10;

/** Props for {@link HomeRow}. */
export type HomeRowProps = {
  /**
   * Shown above the cards as a heading, unless `titleHidden` is set. Also
   * names the list for screen readers when the row has several cards.
   */
  title: string;
  /** Leaves out the title and its link, for cards that already say what they are. */
  titleHidden?: boolean;
  /** A link at the right of the title, such as "See all". */
  action?: { label: string; onPress: () => void };
  /**
   * The row's cards in order, each with the width it takes in a sideways row.
   * A row with one card ignores the width and spans the screen, inset from
   * its edges unless `edgeToEdge` is set.
   */
  cards: { key: string; width: number; edgeToEdge?: boolean; node: ReactNode }[];
};

/** Props for {@link HomeRail}. */
export type HomeRailProps = {
  /** Read to screen readers as the name of the scrolling list. */
  accessibilityLabel: string;
  /** The items, each sized by its own width. */
  children: ReactNode;
  /**
   * The width every item shares, in points. Set it to make the rail stop on
   * one item at a time.
   */
  snapWidth?: number;
};

/**
 * Scrolls its children sideways from screen edge to screen edge, inset at
 * rest like the rest of Home, so the next item peeks in at the edge.
 */
export function HomeRail({ accessibilityLabel, children, snapWidth }: HomeRailProps) {
  return (
    <ScrollView
      horizontal
      {...(snapWidth !== undefined && {
        snapToInterval: snapWidth + HOME_RAIL_GAP,
        decelerationRate: "fast" as const,
        disableIntervalMomentum: true,
      })}
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={accessibilityLabel}
      contentContainerStyle={{ paddingHorizontal: SCREEN_INSET, gap: HOME_RAIL_GAP }}
    >
      {children}
    </ScrollView>
  );
}

/**
 * Draws one titled Home row. Several cards scroll sideways from edge to edge,
 * so the next card shows at the screen edge; a single card spans the width.
 */
export default function HomeRow({ title, titleHidden = false, action, cards }: HomeRowProps) {
  const { colors, fonts } = useTheme();
  return (
    <View style={titleHidden && { marginTop: spacing.xl }}>
      {titleHidden ? null : (
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 26,
            marginBottom: 12,
            marginHorizontal: SCREEN_INSET + 4,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.heading, color: colors.text }}
          >
            {title}
          </Text>
          {action ? (
            <Pressable onPress={action.onPress} accessibilityRole="link" hitSlop={12}>
              <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.label, color: colors.textMuted }}>
                {action.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
      {cards.length === 1 ? (
        <View style={{ paddingHorizontal: cards[0].edgeToEdge ? 0 : SCREEN_INSET }}>
          {cards[0].node}
        </View>
      ) : (
        <HomeRail accessibilityLabel={title}>
          {cards.map(({ key, width, node }) => (
            <View key={key} testID={`home-card-${key}`} style={{ width }}>
              {node}
            </View>
          ))}
        </HomeRail>
      )}
    </View>
  );
}
