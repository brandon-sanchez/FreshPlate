import type { ComponentType } from "react";
import type { Href } from "expo-router";
import type { HomeCardSpec, HomeRowSpec } from "@/lib/home-layout";
import type { HomeData } from "@/components/home/home-data";
import ExpiredFoodsCard from "@/components/home/expired-foods-card";
import UseItUpCard from "@/components/home/use-it-up-card";

/** A titled row Home can show. Rows without a registered card never render. */
export type HomeRowType = HomeRowSpec & {
  title: string;
  /** Leaves the title and link off the screen, for cards that say what they are. */
  titleHidden?: boolean;
  /** A link at the right of the row's title, such as "See all". */
  action?: { label: string; href: Href };
};

/** A card Home can show inside a row. Registering one in {@link HOME_CARDS} is all it takes. */
export type HomeCardType = HomeCardSpec & {
  /** Width in points in a sideways row. A row's only card spans the screen instead. */
  width: number;
  /**
   * Says whether the card has anything to show; a row whose cards all say no
   * doesn't render. Defaults to always.
   */
  hasContent?: (data: HomeData) => boolean;
  /**
   * Lets the card span the screen edge to edge when it is its row's only
   * card, for a card that scrolls its own items sideways.
   */
  edgeToEdge?: boolean;
  Card: ComponentType<{ data: HomeData }>;
};

/** Home's rows in their default order, under the text box. */
export const HOME_ROWS: readonly HomeRowType[] = [
  { id: "this_week", title: "This week" },
  {
    id: "use_it_up",
    title: "Use it up",
    titleHidden: true,
  },
  { id: "pick_up", title: "Pick up where you left off" },
  { id: "needs_a_look", title: "Needs a look", titleHidden: true },
  { id: "cook_again", title: "Cook again", hiddenByDefault: true },
];

/** Every card Home can show, in their default order within each row. */
export const HOME_CARDS: readonly HomeCardType[] = [
  {
    id: "use_soon_foods",
    row: "use_it_up",
    width: 300,
    edgeToEdge: true,
    hasContent: (data) => data.kitchen.useSoon.length > 0,
    Card: UseItUpCard,
  },
  {
    id: "expired_foods",
    row: "needs_a_look",
    width: 300,
    hasContent: (data) => data.kitchen.expired.length > 0,
    Card: ExpiredFoodsCard,
  },
];
