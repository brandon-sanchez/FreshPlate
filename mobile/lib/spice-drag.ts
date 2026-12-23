/** A group's card on the edit screen, in points. */
export type EditLayoutGroup = {
  id: string;
  headerHeight: number;
  /** The rows under the header, or `null` while the group is closed. */
  items: readonly { id: string; height: number }[] | null;
};

/** Where everything on the edit screen sits, measured from the top of its scrolling content. */
export type EditLayout = {
  /** The top of the first card. */
  top: number;
  /** The space between two cards. */
  gap: number;
  groups: readonly EditLayoutGroup[];
};

/**
 * The gap in the list where a dragged group or item will land. Indexes count
 * the other groups, or the other items of `groupId`. `intoId` is the closed
 * group an item is over, which takes it at its end in place of the slot.
 */
export type Slot =
  | { kind: "group"; index: number }
  | { kind: "item"; groupId: string; index: number; intoId: string | null };

/** The space on each side of a card, in points. */
export const CARD_MARGIN = 16;
/** How far an item's handle is inset from its card's edge, in points. */
export const ITEM_INSET = 28;
/** The width of the area around a row's dots that starts a drag, in points. */
export const HANDLE_WIDTH = 44;

/**
 * Returns the group or item whose handle is at a point in the scrolling
 * content, with the top of its row, or `null`.
 */
export function handleAt(
  layout: EditLayout,
  x: number,
  y: number,
): { id: string; top: number } | null {
  "worklet";
  const onHandle = (left: number) => x >= left && x < left + HANDLE_WIDTH;
  let top = layout.top;
  for (const group of layout.groups) {
    if (y >= top && y < top + group.headerHeight) {
      return onHandle(CARD_MARGIN) ? { id: group.id, top } : null;
    }
    top += group.headerHeight;
    for (const item of group.items ?? []) {
      if (y >= top && y < top + item.height) {
        return onHandle(CARD_MARGIN + ITEM_INSET) ? { id: item.id, top } : null;
      }
      top += item.height;
    }
    top += layout.gap;
  }
  return null;
}

/**
 * Takes a group or item out of the layout to drag it. Lifting a group closes
 * every group. Returns `null` if the id isn't in the layout.
 */
export function liftFrom(
  layout: EditLayout,
  id: string,
): { rest: EditLayout; height: number; slot: Slot } | null {
  "worklet";
  const index = layout.groups.findIndex((g) => g.id === id);
  if (index >= 0) {
    const groups = layout.groups
      .filter((g) => g.id !== id)
      .map((g) => ({ id: g.id, headerHeight: g.headerHeight, items: null }));
    return {
      rest: { top: layout.top, gap: layout.gap, groups },
      height: layout.groups[index].headerHeight,
      slot: { kind: "group", index },
    };
  }
  for (const group of layout.groups) {
    const items = group.items ?? [];
    const itemIndex = items.findIndex((item) => item.id === id);
    if (itemIndex < 0) continue;
    const groups = layout.groups.map((g) =>
      g.id === group.id
        ? { id: g.id, headerHeight: g.headerHeight, items: items.filter((item) => item.id !== id) }
        : g,
    );
    return {
      rest: { top: layout.top, gap: layout.gap, groups },
      height: items[itemIndex].height,
      slot: { kind: "item", groupId: group.id, index: itemIndex, intoId: null },
    };
  }
  return null;
}

/**
 * Returns the slot for a dragged row whose middle is at `center`, or `slot`
 * itself when nothing changes. The row passes a neighbor when its middle passes
 * the neighbor's, except that an item goes:
 *
 * - into a closed group while it is over that group's header.
 * - into an open group right below a closed one from the top of its header.
 * - into the topmost open group from anywhere else above it.
 *
 * @param rest - The layout without the dragged row, from {@link liftFrom}.
 * @param height - The dragged row's height.
 */
export function nextSlot(rest: EditLayout, height: number, slot: Slot, center: number): Slot {
  "worklet";
  let top = rest.top;
  if (slot.kind === "group") {
    let index = 0;
    for (let i = 0; i < rest.groups.length; i++) {
      if (i === slot.index) top += height + rest.gap;
      const { headerHeight } = rest.groups[i];
      if (top + headerHeight / 2 < center) index = i + 1;
      top += headerHeight + rest.gap;
    }
    return index === slot.index ? slot : { kind: "group", index };
  }

  let { groupId, index } = slot;
  let intoId: string | null = null;
  let belowClosed = false;
  let isTopmostOpen = true;
  for (const group of rest.groups) {
    if (!group.items) {
      if (center > top && center < top + group.headerHeight) intoId = group.id;
      top += group.headerHeight + rest.gap;
      belowClosed = true;
      continue;
    }
    if (isTopmostOpen || top + (belowClosed ? 0 : group.headerHeight / 2) < center) {
      groupId = group.id;
      index = 0;
    }
    belowClosed = false;
    isTopmostOpen = false;
    top += group.headerHeight;
    for (let i = 0; i <= group.items.length; i++) {
      if (group.id === slot.groupId && i === slot.index) top += height;
      const item = group.items[i];
      if (!item) break;
      if (top + item.height / 2 < center) {
        groupId = group.id;
        index = i + 1;
      }
      top += item.height;
    }
    top += rest.gap;
  }
  if (intoId) {
    return intoId === slot.intoId ? slot : { ...slot, intoId };
  }
  if (groupId === slot.groupId && index === slot.index && slot.intoId === null) return slot;
  return { kind: "item", groupId, index, intoId: null };
}

/** Returns the top of the row that lands in `slot`, or of the closed group that takes it. */
export function slotTop(rest: EditLayout, height: number, slot: Slot): number {
  "worklet";
  let top = rest.top;
  if (slot.kind === "group") {
    for (const group of rest.groups.slice(0, slot.index)) top += group.headerHeight + rest.gap;
    return top;
  }
  for (const group of rest.groups) {
    if (group.id === slot.intoId) return top;
    if (group.id === slot.groupId && !slot.intoId) {
      const above = (group.items ?? []).slice(0, slot.index);
      return above.reduce((sum, item) => sum + item.height, top + group.headerHeight);
    }
    top += group.headerHeight + rest.gap;
    for (const item of group.items ?? []) top += item.height;
    if (group.id === slot.groupId) top += height;
  }
  return top;
}

/** Returns the height of the scrolling content once every group is closed. */
export function closedContentHeight(layout: EditLayout, contentHeight: number): number {
  "worklet";
  const rows = layout.groups.flatMap((g) => g.items ?? []);
  return contentHeight - rows.reduce((sum, row) => sum + row.height, 0);
}

/**
 * Returns the scroll offset that keeps a lifted group under the finger once
 * every group is closed, kept within the ends of the list.
 *
 * @param shift - How far closing the groups moves the lifted one. Negative is up.
 * @param contentHeight - From {@link closedContentHeight}.
 */
export function offsetOnceClosed(
  offset: number,
  shift: number,
  contentHeight: number,
  viewportHeight: number,
): number {
  "worklet";
  return Math.min(Math.max(offset + shift, 0), Math.max(0, contentHeight - viewportHeight));
}
