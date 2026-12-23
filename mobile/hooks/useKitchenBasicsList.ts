import { randomUUID } from "expo-crypto";
import { useMemo } from "react";
import {
  replaceEqualDeep,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { showUndoToast } from "@/components/toastConfig";
import {
  addBasic,
  allBasics,
  cleanName,
  findBasic,
  keepTicks,
  sameArrangement,
  setOnHand,
  type Edit,
  type KitchenBasic,
  type KitchenBasicsList,
  type Refusal,
} from "@/lib/kitchen-basics";
import { RETRY_HINT } from "@/lib/lotRpc";
import { supabase } from "@/lib/supabase";
import Toast, { type ToastShowParams } from "@/lib/toast";
import { useAuthStore } from "@/stores/auth";

type ArrangementEdit = (list: KitchenBasicsList) => Edit;

type UnsavedEdit =
  | { kind: "tick"; basic: KitchenBasic }
  | { kind: "arrangement"; edit: ArrangementEdit };

type StoredList = {
  revision: number;
  list: KitchenBasicsList;
  mayBeOutdated: boolean;
};

type EditedList = {
  stored: StoredList;
  unsaved: readonly UnsavedEdit[];
  shown: KitchenBasicsList;
};

type CachedList = EditedList & { localChangeCount: number };

type HouseholdRow = {
  kitchen_basics_revision: number;
  kitchen_basic_groups: {
    id: string;
    name: string;
    position: number;
    kitchen_basics: { id: string; name: string; on_hand: boolean; position: number }[];
  }[];
};

/** What adding a name did: where the item is, or why nothing was added. */
export type AddResult =
  | { ok: true; basicId: string; groupId: string }
  | { ok: false; refusal: Refusal };

/** Edits the household's spices and staples, from {@link useKitchenBasicsEditor}. */
export type KitchenBasicsEditor = {
  /** Ticks or unticks one item. Offers no Undo, because a second tap reverses it. */
  setOnHand: (basicId: string, onHand: boolean) => void;
  /**
   * Adds a ticked item to a group and offers Undo. A name the list already has,
   * in any group, is ticked where it is instead, and one already ticked only
   * gets a toast saying where it is.
   */
  add: (name: string, groupId: string) => AddResult;
  /**
   * Applies one of the edits in `lib/kitchen-basics.ts` and shows `undoText`
   * with an Undo button for five seconds.
   *
   * @param edit - A pure function. It can run again on a newer list before it is
   * saved, so generate any new id outside it.
   * @returns Why the edit was refused, or `null` when it was applied or changed
   * nothing. Only an applied edit shows the toast.
   */
  change: (edit: ArrangementEdit, undoText: string) => Refusal | null;
};

/**
 * Returns the household's groups of spices and staples, in their saved order,
 * with unsaved edits applied.
 *
 * Reads `households.kitchen_basics_revision` with its `kitchen_basic_groups`
 * and `kitchen_basics` in one request, so all three come from one snapshot,
 * under the query key `['kitchen_basic_groups', householdId]`. Stays idle until
 * the auth store has a `householdId`. {@link useKitchenBasicsEditor} refetches
 * it after its last save.
 */
export function useKitchenBasicsList() {
  return useCachedList((cached) => cached.shown);
}

/**
 * Returns the saved name of each item that is saved as on hand, by its id, or
 * `undefined` while the list loads. An unsaved tick, item or name isn't in it.
 *
 * Reads the same query as {@link useKitchenBasicsList}.
 */
export function useSavedOnHandNames(): Record<string, string> | undefined {
  return useCachedList((cached) =>
    Object.fromEntries(
      allBasics(cached.stored.list)
        .filter((b) => b.onHand)
        .map((b) => [b.id, b.name]),
    ),
  ).data;
}

function useCachedList<T>(select: (cached: CachedList) => T) {
  const householdId = useAuthStore((s) => s.householdId);
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: listKey(householdId),
    enabled: householdId !== null,
    queryFn: async () => {
      const localChangeCount =
        queryClient.getQueryData<CachedList>(listKey(householdId))?.localChangeCount ?? 0;
      return { ...applyValidEdits(await readList(householdId!), []), localChangeCount };
    },
    structuralSharing: dropOverlappingRead,
    select,
  });
}

/**
 * Returns the edits for the list that {@link useKitchenBasicsList} reads.
 *
 * Every edit shows at once and is saved in the order it was made, one request
 * at a time. A tick updates `kitchen_basics.on_hand` on its row. Anything else
 * sends the whole list to the `arrange_kitchen_basics` RPC, and such edits made
 * in a row can share a request. The query refetches after the last save.
 *
 * An edit is dropped only with a toast: when the database refuses it, when
 * another phone changed the list first, or when the connection fails. Later
 * edits are kept unless they no longer make sense on the stored list, or that
 * list can't be read.
 */
export function useKitchenBasicsEditor(): KitchenBasicsEditor {
  const householdId = useAuthStore((s) => s.householdId);
  const queryClient = useQueryClient();
  const mutationKey = ["save_kitchen_basics", householdId];
  const { mutate: save } = useMutation({
    mutationKey,
    scope: { id: mutationKey.join(":") },
    mutationFn: () => saveUnsavedEdits(queryClient, householdId!),
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: listKey(householdId) });
    },
  });

  return useMemo(() => {
    const shown = () =>
      queryClient.getQueryData<CachedList>(listKey(householdId))?.shown ?? [];

    const apply = (edit: UnsavedEdit) => {
      updateCache(queryClient, householdId, ({ stored, unsaved }) =>
        applyValidEdits(stored, [...unsaved, edit]),
      );
      save();
    };

    const tick = (basicId: string, onHand: boolean) => {
      const basic = allBasics(shown()).find((b) => b.id === basicId);
      if (basic) apply({ kind: "tick", basic: { ...basic, onHand } });
    };

    const change = (requested: ArrangementEdit, undoText: string) => {
      const { edit, undo } = withUndo(requested);
      const before = shown();
      const result = edit(before);
      if (!result.ok) return result.refusal;
      if (sameArrangement(before, result.list)) return null;
      apply({ kind: "arrangement", edit });
      showUndoToast({
        text1: undoText,
        onUndo: () => {
          if (undo(shown()).ok) apply({ kind: "arrangement", edit: undo });
          else Toast.show(listChangedToast(1));
        },
      });
      return null;
    };

    const add = (name: string, groupId: string): AddResult => {
      const listed = findBasic(shown(), name);
      if (listed) {
        const { basic, group } = listed;
        if (basic.onHand) {
          Toast.show({ type: "info", text1: `${basic.name} is already in ${group.name}` });
        } else {
          tick(basic.id, true);
          showUndoToast({
            text1: `Added ${basic.name} to ${group.name}`,
            onUndo: () => tick(basic.id, false),
          });
        }
        return { ok: true, basicId: basic.id, groupId: group.id };
      }
      const id = randomUUID();
      const groupName = shown().find((g) => g.id === groupId)?.name;
      const refusal = change(
        (list) => addBasic(list, { id, name, groupId }),
        `Added ${cleanName(name)} to ${groupName}`,
      );
      return refusal ? { ok: false, refusal } : { ok: true, basicId: id, groupId };
    };

    return { setOnHand: tick, add, change };
  }, [householdId, queryClient, save]);
}

const REJECTED_EDIT_CODES = [
  "KITCHEN_BASICS_FULL",
  "KITCHEN_BASICS_DUPLICATE",
  "KITCHEN_BASICS_INVALID",
];

function listKey(householdId: string | null) {
  return ["kitchen_basic_groups", householdId] as const;
}

function updateCache(
  queryClient: QueryClient,
  householdId: string | null,
  update: (cached: CachedList) => EditedList,
) {
  queryClient.setQueryData<CachedList>(
    listKey(householdId),
    (cached) => cached && { ...update(cached), localChangeCount: cached.localChangeCount + 1 },
  );
}

function dropOverlappingRead(current: unknown, next: unknown): unknown {
  // TanStack Query also calls this with the results of `select`.
  if (!isCachedList(current) || !isCachedList(next)) return replaceEqualDeep(current, next);
  const mayPredateLocalEdits =
    next.localChangeCount < current.localChangeCount ||
    (next.localChangeCount === current.localChangeCount && current.unsaved.length > 0);
  return mayPredateLocalEdits ? current : replaceEqualDeep(current, next);
}

function isCachedList(data: unknown): data is CachedList {
  return typeof data === "object" && data !== null && "localChangeCount" in data;
}

async function readList(householdId: string): Promise<StoredList> {
  const { data, error } = await supabase
    .from("households")
    .select(
      "kitchen_basics_revision, kitchen_basic_groups(id, name, position, kitchen_basics(id, name, on_hand, position))",
    )
    .eq("id", householdId)
    .single();
  if (error) throw error;
  const row = data as unknown as HouseholdRow;
  const list = byPosition(row.kitchen_basic_groups).map((group) => ({
    id: group.id,
    name: group.name,
    basics: byPosition(group.kitchen_basics).map((basic) => ({
      id: basic.id,
      name: basic.name,
      onHand: basic.on_hand,
    })),
  }));
  return { revision: row.kitchen_basics_revision, list, mayBeOutdated: false };
}

function byPosition<T extends { position: number }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.position - b.position);
}

function applyValidEdits(stored: StoredList, edits: readonly UnsavedEdit[]): EditedList {
  let shown = stored.list;
  const unsaved = edits.filter((edit) => {
    const result = applyEdit(shown, edit);
    if (result.ok) shown = result.list;
    return result.ok;
  });
  return { stored, unsaved, shown };
}

function applyEdit(list: KitchenBasicsList, unsaved: UnsavedEdit): Edit {
  if (unsaved.kind === "arrangement") return unsaved.edit(list);
  const { id, onHand } = unsaved.basic;
  if (!allBasics(list).some((b) => b.id === id)) return { ok: false, refusal: "missing" };
  return { ok: true, list: setOnHand(list, id, onHand) };
}

function withUndo(requested: ArrangementEdit): { edit: ArrangementEdit; undo: ArrangementEdit } {
  let beforeLatestRun: KitchenBasicsList = [];
  let afterLatestRun: KitchenBasicsList = [];
  return {
    edit: (list) => {
      const result = requested(list);
      if (result.ok) [beforeLatestRun, afterLatestRun] = [list, result.list];
      return result;
    },
    undo: (list) =>
      sameArrangement(list, afterLatestRun)
        ? { ok: true, list: keepTicks(beforeLatestRun, list) }
        : { ok: false, refusal: "changed" },
  };
}

async function saveUnsavedEdits(queryClient: QueryClient, householdId: string): Promise<void> {
  const cached = () => queryClient.getQueryData<CachedList>(listKey(householdId));

  const removeSettledAndInvalid = (count: number, stored: StoredList) => {
    const unsaved = cached()?.unsaved ?? [];
    const next = applyValidEdits(stored, unsaved.slice(count));
    updateCache(queryClient, householdId, () => next);
    return unsaved.filter((edit) => !next.unsaved.includes(edit));
  };

  const settleSaved = (count: number, stored: StoredList) => {
    const lostCount = removeSettledAndInvalid(count, stored).length - count;
    if (lostCount > 0) Toast.show(listChangedToast(lostCount));
  };

  const settleFailed = (count: number, stored: StoredList, error: unknown) =>
    Toast.show(saveErrorToast(error, removeSettledAndInvalid(count, stored)));

  const reload = async (stored: StoredList, batch: readonly UnsavedEdit[], error?: unknown) => {
    let latest: StoredList;
    try {
      latest = await readList(householdId);
    } catch {
      settleFailed(Infinity, { ...stored, mayBeOutdated: true }, error);
      return;
    }
    if (isStored(batch, stored, latest)) settleSaved(batch.length, latest);
    else if (latest.revision === stored.revision) settleFailed(batch.length, latest, error);
    else Toast.show(listChangedToast(removeSettledAndInvalid(batch.length, latest).length));
  };

  let savedAlone = 0;
  for (let now = cached(); now && now.unsaved.length > 0; now = cached()) {
    const { stored, unsaved } = now;
    if (stored.mayBeOutdated) {
      await reload(stored, []);
      continue;
    }
    const batch = savedAlone > 0 ? unsaved.slice(0, 1) : editsForNextRequest(unsaved);
    savedAlone = Math.max(0, savedAlone - 1);
    try {
      settleSaved(batch.length, await saveBatch(householdId, stored, batch));
    } catch (error) {
      if (!isRejectedEdit(error)) await reload(stored, batch, error);
      else if (batch.length > 1) savedAlone = batch.length;
      else settleFailed(1, stored, error);
    }
  }
}

function editsForNextRequest(unsaved: readonly UnsavedEdit[]): readonly UnsavedEdit[] {
  if (unsaved[0]?.kind === "tick") return unsaved.slice(0, 1);
  const firstTick = unsaved.findIndex((edit) => edit.kind === "tick");
  return firstTick === -1 ? unsaved : unsaved.slice(0, firstTick);
}

async function saveBatch(
  householdId: string,
  stored: StoredList,
  batch: readonly UnsavedEdit[],
): Promise<StoredList> {
  const list = applyValidEdits(stored, batch).shown;
  const [first] = batch;
  if (first.kind === "tick") await writeTick(first.basic);
  else if (!sameArrangement(list, stored.list)) {
    const revision = await writeArrangement(householdId, stored.revision, list);
    return { ...stored, revision, list };
  }
  return { ...stored, list };
}

function isStored(
  batch: readonly UnsavedEdit[],
  before: StoredList,
  latest: StoredList,
): boolean {
  return batch.every((edit) =>
    edit.kind === "tick"
      ? allBasics(latest.list).some((b) => b.id === edit.basic.id && b.onHand === edit.basic.onHand)
      : sameArrangement(applyValidEdits(before, batch).shown, latest.list),
  );
}

/** Resolves to the list's new revision. */
async function writeArrangement(
  householdId: string,
  revision: number,
  list: KitchenBasicsList,
): Promise<number> {
  const { data, error } = await supabase.rpc("arrange_kitchen_basics", {
    p_household_id: householdId,
    p_revision: revision,
    p_groups: list.map((group) => ({
      id: group.id,
      name: group.name,
      basics: group.basics.map((b) => ({ id: b.id, name: b.name, on_hand: b.onHand })),
    })),
  });
  if (error) throw error;
  return data as number;
}

async function writeTick({ id, onHand }: KitchenBasic): Promise<void> {
  const { data, error } = await supabase
    .from("kitchen_basics")
    .update({ on_hand: onHand })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  // PostgREST reports no error for an update that matches no row.
  if (data.length === 0) throw new Error("KITCHEN_BASICS_CHANGED");
}

function isRejectedEdit(error: unknown): boolean {
  return REJECTED_EDIT_CODES.includes(codeOf(error));
}

/**
 * Returns the toast for edits that were dropped because another phone changed
 * the list.
 */
export function listChangedToast(droppedCount: number): ToastShowParams {
  const changes = droppedCount > 1 ? `${droppedCount} changes` : "change";
  return {
    type: "error",
    text1: "Your list changed on another phone",
    text2: `This is the latest. Try your ${changes} again.`,
  };
}

function saveErrorToast(error: unknown, dropped: readonly UnsavedEdit[]): ToastShowParams {
  if (codeOf(error) === "KITCHEN_BASICS_FULL") {
    return {
      type: "info",
      text1: "That's as many as recipes can use",
      text2: "Untick one you don't have, then try again.",
    };
  }
  const [first] = dropped;
  let text1 = "Couldn't save your changes";
  if (dropped.length > 1) text1 = `Couldn't save ${dropped.length} of your changes`;
  else if (first?.kind === "tick") text1 = `Couldn't update ${first.basic.name}`;
  return { type: "error", text1, text2: RETRY_HINT };
}

function codeOf(error: unknown): string {
  return (error as { message?: string } | undefined)?.message ?? "";
}
