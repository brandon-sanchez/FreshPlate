/** One spice or staple on the household's list. */
export type KitchenBasic = {
  readonly id: string;
  readonly name: string;
  /** Whether the household has it. Recipes use only the ones it has. */
  readonly onHand: boolean;
};

/** A named group of spices and staples, in the order the cook arranged them. */
export type KitchenBasicGroup = {
  readonly id: string;
  readonly name: string;
  readonly basics: readonly KitchenBasic[];
};

/** The household's groups in order. No two items share a name, and no two groups do. */
export type KitchenBasicsList = readonly KitchenBasicGroup[];

/**
 * Why an edit changed nothing.
 *
 * - `duplicate`: another item, or another group, has that name.
 * - `invalid-name`: the name has no letter or digit, or is over {@link MAX_NAME_LENGTH}.
 * - `list-full`: the household has {@link MAX_BASICS} items.
 * - `groups-full`: the household has {@link MAX_GROUPS} groups.
 * - `missing`: the item or group is gone, or can't move further that way.
 */
export type Refusal = "duplicate" | "invalid-name" | "list-full" | "groups-full" | "missing";

/** The list after an edit, or why the edit was refused. */
export type Edit = { ok: true; list: KitchenBasicsList } | { ok: false; refusal: Refusal };

/** The most items a household may list. Mirrors `arrange_kitchen_basics`. */
export const MAX_BASICS = 200;

/** The most groups a household may have. Mirrors `arrange_kitchen_basics`. */
export const MAX_GROUPS = 30;

/** The longest item or group name, in characters. Mirrors the name CHECK constraints. */
export const MAX_NAME_LENGTH = 40;

const OTHER_GROUP_NAME = "Other";

/**
 * Returns the key two names are compared by: lowercase letters and digits
 * with single spaces between words, so "Za'atar " and "za atar" match. Empty
 * for a name with no letter or digit.
 */
export function nameKey(name: string): string {
  return name
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Returns a typed name with extra spaces removed and its first letter capitalized. */
export function cleanName(name: string): string {
  const tidy = name.replace(/\s+/g, " ").trim();
  return tidy.charAt(0).toUpperCase() + tidy.slice(1);
}

/** Returns the item with that name and the group it is in, or `null`. */
export function findBasic(
  list: KitchenBasicsList,
  name: string,
): { basic: KitchenBasic; group: KitchenBasicGroup } | null {
  const key = nameKey(name);
  for (const group of list) {
    const basic = group.basics.find((b) => nameKey(b.name) === key);
    if (basic) return { basic, group };
  }
  return null;
}

/** Returns the list with one item ticked or unticked. */
export function setOnHand(
  list: KitchenBasicsList,
  basicId: string,
  onHand: boolean,
): KitchenBasicsList {
  return mapBasics(list, (b) => (b.id === basicId ? { ...b, onHand } : b));
}

/** Adds a ticked item at the end of a group. */
export function addBasic(
  list: KitchenBasicsList,
  { id, name, groupId }: { id: string; name: string; groupId: string },
): Edit {
  const refusal = refuseName(name, allBasics(list));
  if (refusal) return refuse(refusal);
  if (allBasics(list).length >= MAX_BASICS) return refuse("list-full");
  return editGroup(list, groupId, (group) => ({
    ...group,
    basics: [...group.basics, { id, name: cleanName(name), onHand: true }],
  }));
}

/** Renames an item where it is. */
export function renameBasic(list: KitchenBasicsList, basicId: string, name: string): Edit {
  if (!groupOf(list, basicId)) return refuse("missing");
  const refusal = refuseName(name, allBasics(list), basicId);
  if (refusal) return refuse(refusal);
  return done(mapBasics(list, (b) => (b.id === basicId ? { ...b, name: cleanName(name) } : b)));
}

/**
 * Moves an item to a place in any group.
 *
 * @param to.index - Its position in that group once moved. A position past the end means last.
 */
export function moveBasic(
  list: KitchenBasicsList,
  basicId: string,
  to: { groupId: string; index: number },
): Edit {
  const basic = allBasics(list).find((b) => b.id === basicId);
  if (!basic) return refuse("missing");
  return editGroup(withoutBasic(list, basicId), to.groupId, (group) => ({
    ...group,
    basics: insertAt(group.basics, to.index, basic),
  }));
}

/** Moves an item one place, crossing into the next group at the end of its own. */
export function stepBasic(
  list: KitchenBasicsList,
  basicId: string,
  direction: "up" | "down",
): Edit {
  const group = groupOf(list, basicId);
  if (!group) return refuse("missing");
  const step = direction === "up" ? -1 : 1;
  const index = group.basics.findIndex((b) => b.id === basicId) + step;
  if (group.basics[index]) return moveBasic(list, basicId, { groupId: group.id, index });
  const neighbor = list[list.indexOf(group) + step];
  if (!neighbor) return refuse("missing");
  return moveBasic(list, basicId, {
    groupId: neighbor.id,
    index: direction === "up" ? neighbor.basics.length : 0,
  });
}

/** Removes an item from the list. */
export function removeBasic(list: KitchenBasicsList, basicId: string): Edit {
  return groupOf(list, basicId) ? done(withoutBasic(list, basicId)) : refuse("missing");
}

/** Adds an empty group at the end. */
export function addGroup(
  list: KitchenBasicsList,
  { id, name }: { id: string; name: string },
): Edit {
  const refusal = refuseName(name, list);
  if (refusal) return refuse(refusal);
  if (list.length >= MAX_GROUPS) return refuse("groups-full");
  return done([...list, { id, name: cleanName(name), basics: [] }]);
}

/** Renames a group. */
export function renameGroup(list: KitchenBasicsList, groupId: string, name: string): Edit {
  const refusal = refuseName(name, list, groupId);
  if (refusal) return refuse(refusal);
  return editGroup(list, groupId, (group) => ({ ...group, name: cleanName(name) }));
}

/**
 * Moves a group.
 *
 * @param index - Its position once moved, from 0.
 */
export function moveGroup(list: KitchenBasicsList, groupId: string, index: number): Edit {
  const group = list.find((g) => g.id === groupId);
  if (!group || !list[index]) return refuse("missing");
  return done(insertAt(without(list, groupId), index, group));
}

/**
 * Removes a group. `keep` moves its items to the end of the group named
 * "Other", which is created last under `otherId` when there is none. `drop`
 * removes them too.
 */
export function removeGroup(
  list: KitchenBasicsList,
  groupId: string,
  items: { basics: "drop" } | { basics: "keep"; otherId: string },
): Edit {
  const group = list.find((g) => g.id === groupId);
  if (!group) return refuse("missing");
  const rest = without(list, groupId);
  if (items.basics === "drop" || group.basics.length === 0) return done(rest);
  const other = findGroup(rest, OTHER_GROUP_NAME);
  if (!other) {
    return done([...rest, { id: items.otherId, name: OTHER_GROUP_NAME, basics: group.basics }]);
  }
  return editGroup(rest, other.id, (g) => ({ ...g, basics: [...g.basics, ...group.basics] }));
}

/** Returns whether removing this group can move its items to "Other". False for "Other" itself. */
export function canKeepItems(group: KitchenBasicGroup): boolean {
  return nameKey(group.name) !== nameKey(OTHER_GROUP_NAME);
}

/**
 * Returns `list` with the ticks of `ticks`. Items that only `list` has keep
 * their own. Going back to an earlier list this way reverts no tick made since.
 */
export function keepTicks(list: KitchenBasicsList, ticks: KitchenBasicsList): KitchenBasicsList {
  const onHand = new Map(allBasics(ticks).map((b) => [b.id, b.onHand]));
  return mapBasics(list, (b) => ({ ...b, onHand: onHand.get(b.id) ?? b.onHand }));
}

/** Returns whether two lists have the same groups, items, names and order. Ignores ticks. */
export function sameArrangement(a: KitchenBasicsList, b: KitchenBasicsList): boolean {
  return a === b || arrangementKey(a) === arrangementKey(b);
}

/** Returns every item, in list order. */
export function allBasics(list: KitchenBasicsList): KitchenBasic[] {
  return list.flatMap((group) => group.basics);
}

function arrangementKey(list: KitchenBasicsList): string {
  return JSON.stringify(list.map((g) => [g.id, g.name, g.basics.map((b) => [b.id, b.name])]));
}

function done(list: KitchenBasicsList): Edit {
  return { ok: true, list };
}

function refuse(refusal: Refusal): Edit {
  return { ok: false, refusal };
}

function refuseName(
  name: string,
  taken: readonly { id: string; name: string }[],
  ownId?: string,
): Refusal | null {
  const key = nameKey(name);
  if (key === "" || cleanName(name).length > MAX_NAME_LENGTH) return "invalid-name";
  return taken.some((t) => t.id !== ownId && nameKey(t.name) === key) ? "duplicate" : null;
}

function findGroup(list: KitchenBasicsList, name: string) {
  return list.find((g) => nameKey(g.name) === nameKey(name));
}

function groupOf(list: KitchenBasicsList, basicId: string) {
  return list.find((g) => g.basics.some((b) => b.id === basicId));
}

function editGroup(
  list: KitchenBasicsList,
  groupId: string,
  edit: (group: KitchenBasicGroup) => KitchenBasicGroup,
): Edit {
  if (!list.some((g) => g.id === groupId)) return refuse("missing");
  return done(list.map((g) => (g.id === groupId ? edit(g) : g)));
}

function mapBasics(
  list: KitchenBasicsList,
  map: (basic: KitchenBasic) => KitchenBasic,
): KitchenBasicsList {
  return list.map((group) => ({ ...group, basics: group.basics.map(map) }));
}

function withoutBasic(list: KitchenBasicsList, basicId: string): KitchenBasicsList {
  return list.map((group) => ({ ...group, basics: without(group.basics, basicId) }));
}

function without<T extends { id: string }>(items: readonly T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

function insertAt<T>(items: readonly T[], index: number, item: T): T[] {
  return [...items.slice(0, index), item, ...items.slice(index)];
}
