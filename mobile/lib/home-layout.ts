/** A Home row type as the layout sees it: its id and whether new users see it. */
export type HomeRowSpec = {
  id: string;
  /** Starts hidden in the default layout; the user can switch it on. */
  hiddenByDefault?: boolean;
};

/** A Home card type as the layout sees it: its id, its row and whether new users see it. */
export type HomeCardSpec = {
  id: string;
  /** Id of the {@link HomeRowSpec} the card belongs to. */
  row: string;
  /** Starts hidden in the default layout; the user can switch it on. */
  hiddenByDefault?: boolean;
};

/**
 * A layout as stored in `home_layouts.layout`: rows in display order, each with
 * its cards in display order and a hidden flag on both.
 */
export type SavedHomeLayout = {
  id: string;
  hidden: boolean;
  cards: { id: string; hidden: boolean }[];
}[];

/** A row placed by {@link resolveHomeLayout}, with every registered card of that row. */
export type ResolvedHomeRow<R extends HomeRowSpec, C extends HomeCardSpec> = {
  row: R;
  hidden: boolean;
  cards: { card: C; hidden: boolean }[];
};

type SavedEntry = { id: string; hidden: boolean; cards?: unknown };

function savedEntries(value: unknown): SavedEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is SavedEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.id === "string" &&
      typeof entry.hidden === "boolean",
  );
}

function placeInOrder<T extends { id: string; hiddenByDefault?: boolean }>(
  items: readonly T[],
  saved: SavedEntry[],
): { item: T; hidden: boolean; entry?: SavedEntry }[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const placed: { item: T; hidden: boolean; entry?: SavedEntry }[] = [];
  const seen = new Set<string>();
  for (const entry of saved) {
    const item = byId.get(entry.id);
    if (!item || seen.has(entry.id)) continue;
    seen.add(entry.id);
    placed.push({ item, hidden: entry.hidden, entry });
  }
  for (const item of items) {
    if (!seen.has(item.id)) placed.push({ item, hidden: item.hiddenByDefault ?? false });
  }
  return placed;
}

/**
 * Applies a user's saved layout to the registered rows and cards.
 *
 * Saved order and hidden flags win. Rows and cards the saved layout doesn't
 * list keep their registry order and default visibility, after the listed ones.
 * Unknown ids, repeats, cards saved under another row and malformed entries
 * are ignored, so any stored value yields a usable layout.
 *
 * @param saved - The stored `home_layouts.layout` value, or `null` for a user
 *   who has never saved one.
 */
export function resolveHomeLayout<R extends HomeRowSpec, C extends HomeCardSpec>(
  rows: readonly R[],
  cards: readonly C[],
  saved: unknown,
): ResolvedHomeRow<R, C>[] {
  return placeInOrder(rows, savedEntries(saved)).map(({ item: row, hidden, entry }) => ({
    row,
    hidden,
    cards: placeInOrder(
      cards.filter((card) => card.row === row.id),
      savedEntries(entry?.cards),
    ).map(({ item: card, hidden: cardHidden }) => ({ card, hidden: cardHidden })),
  }));
}

/**
 * Returns the rows Home draws, each with the cards it draws, in order.
 *
 * A row is drawn when it isn't hidden and at least one of its cards is shown.
 * A card is shown when it isn't hidden and `hasContent` accepts it.
 *
 * @param hasContent - Says whether a card has something to show now, such as
 *   expired foods for an expired-foods card. Defaults to every card.
 */
export function visibleHomeRows<R extends HomeRowSpec, C extends HomeCardSpec>(
  resolved: ResolvedHomeRow<R, C>[],
  hasContent: (card: C) => boolean = () => true,
): { row: R; cards: C[] }[] {
  return resolved
    .filter(({ hidden }) => !hidden)
    .map(({ row, cards }) => ({
      row,
      cards: cards.filter(({ card, hidden }) => !hidden && hasContent(card)).map(({ card }) => card),
    }))
    .filter(({ cards }) => cards.length > 0);
}

/** Returns the stored form of a resolved layout, for saving to `home_layouts`. */
export function toSavedHomeLayout(
  resolved: ResolvedHomeRow<HomeRowSpec, HomeCardSpec>[],
): SavedHomeLayout {
  return resolved.map(({ row, hidden, cards }) => ({
    id: row.id,
    hidden,
    cards: cards.map(({ card, hidden: cardHidden }) => ({ id: card.id, hidden: cardHidden })),
  }));
}

/** Returns the layout a user who never saved one sees, in its stored form. */
export function defaultHomeLayout(
  rows: readonly HomeRowSpec[],
  cards: readonly HomeCardSpec[],
): SavedHomeLayout {
  return toSavedHomeLayout(resolveHomeLayout(rows, cards, null));
}
