import { randomUUID } from "expo-crypto";
import { useMemo } from "react";
import {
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

type StoredList = { revision: number; list: KitchenBasicsList };

type CachedList = { shown: KitchenBasicsList; stored: StoredList };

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
   * @returns Why the edit was refused, or `null` when it was applied.
   */
  change: (edit: (list: KitchenBasicsList) => Edit, undoText: string) => Refusal | null;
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
 * Returns the saved name of each item by its id, or `undefined` while the list
 * loads. An item missing here, or listed under another name, has an edit the
 * server doesn't know about yet.
 *
 * Reads the same query as {@link useKitchenBasicsList}.
 */
export function useSavedBasicNames(): Record<string, string> | undefined {
  return useCachedList((cached) =>
    Object.fromEntries(allBasics(cached.stored.list).map((b) => [b.id, b.name])),
  ).data;
}

function useCachedList<T>(select: (cached: CachedList) => T) {
  const householdId = useAuthStore((s) => s.householdId);
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: listKey(householdId),
    enabled: householdId !== null,
    queryFn: async () => {
      const fetched = await readList(householdId!);
      const cached = queryClient.getQueryData<CachedList>(listKey(householdId));
      return keepUnsavedEdits(cached, fetched);
    },
    select,
  });
}

/**
 * Returns the edits for the list that {@link useKitchenBasicsList} reads.
 *
 * Every edit updates that query's cache at once. Saves then run one at a
 * time: a tick updates `kitchen_basics.on_hand` on its row, and anything else
 * sends the whole list to the `arrange_kitchen_basics` RPC. A save sends the
 * list as it is when its turn comes, so quick edits share one save, and each
 * save carries the revision the one before it returned.
 *
 * A failed save goes back to what the database holds, with a toast. That drops
 * the unsaved edits made on top of it. When another phone changed the list
 * first, the toast says so and the query refetches.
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

    const show = (list: KitchenBasicsList) => {
      updateCache(queryClient, householdId, (cached) => ({ ...cached, shown: list }));
      save();
    };

    const tick = (basicId: string, onHand: boolean) => show(setOnHand(shown(), basicId, onHand));

    const change = (edit: (list: KitchenBasicsList) => Edit, undoText: string) => {
      const before = shown();
      const result = edit(before);
      if (!result.ok) return result.refusal;
      if (sameArrangement(before, result.list)) return null;
      show(result.list);
      showUndoToast({
        text1: undoText,
        onUndo: () => {
          if (sameArrangement(shown(), result.list)) show(keepTicks(before, shown()));
          else Toast.show(CHANGED_TOAST);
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

const CHANGED_TOAST: ToastShowParams = {
  type: "error",
  text1: "Your list changed on another phone",
  text2: "This is the latest. Try your change again.",
};

function listKey(householdId: string | null) {
  return ["kitchen_basic_groups", householdId] as const;
}

/** Drops any read in flight, whose answer may predate the update. */
function updateCache(
  queryClient: QueryClient,
  householdId: string | null,
  update: (cached: CachedList) => CachedList,
) {
  void queryClient.cancelQueries(
    { queryKey: listKey(householdId) },
    { revert: false, silent: true },
  );
  queryClient.setQueryData<CachedList>(listKey(householdId), (cached) => cached && update(cached));
}

async function readList(householdId: string): Promise<CachedList> {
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
  return { shown: list, stored: { revision: row.kitchen_basics_revision, list } };
}

function byPosition<T extends { position: number }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.position - b.position);
}

function keepUnsavedEdits(cached: CachedList | undefined, fetched: CachedList): CachedList {
  return cached && nextUnsavedEdit(cached) ? cached : fetched;
}

type UnsavedEdit = { kind: "arrangement" } | { kind: "tick"; basic: KitchenBasic };

function nextUnsavedEdit({ shown, stored }: CachedList): UnsavedEdit | null {
  if (!sameArrangement(shown, stored.list)) return { kind: "arrangement" };
  const onHand = new Map(allBasics(stored.list).map((b) => [b.id, b.onHand]));
  const basic = allBasics(shown).find((b) => onHand.get(b.id) !== b.onHand);
  return basic ? { kind: "tick", basic } : null;
}

type UpdateCache = (change: (cached: CachedList) => CachedList) => void;

async function saveUnsavedEdits(queryClient: QueryClient, householdId: string): Promise<void> {
  const update: UpdateCache = (change) =>
    updateCache(queryClient, householdId, change);

  for (;;) {
    const cached = queryClient.getQueryData<CachedList>(listKey(householdId));
    const edit = cached ? nextUnsavedEdit(cached) : null;
    if (!cached || !edit) return;
    if (edit.kind === "arrangement") await saveShownArrangement(householdId, cached, update);
    else await saveTick(edit.basic, update);
  }
}

async function saveShownArrangement(
  householdId: string,
  { shown, stored }: CachedList,
  update: UpdateCache,
): Promise<void> {
  try {
    const revision = await writeArrangement(householdId, stored.revision, shown);
    update((now) => ({
      ...now,
      stored: { revision, list: keepTicks(shown, now.stored.list) },
    }));
  } catch (error) {
    update((now) => ({ ...now, shown: keepTicks(now.stored.list, now.shown) }));
    Toast.show(saveErrorToast(error, "Couldn't save your changes"));
  }
}

async function saveTick(basic: KitchenBasic, update: UpdateCache): Promise<void> {
  try {
    await writeTick(basic);
    update((now) => ({
      ...now,
      stored: { ...now.stored, list: setOnHand(now.stored.list, basic.id, basic.onHand) },
    }));
  } catch (error) {
    update((now) => ({ ...now, shown: untickIfUnchanged(now.shown, basic) }));
    Toast.show(saveErrorToast(error, `Couldn't update ${basic.name}`));
  }
}

function untickIfUnchanged(list: KitchenBasicsList, tick: KitchenBasic): KitchenBasicsList {
  const now = allBasics(list).find((b) => b.id === tick.id);
  return now?.onHand === tick.onHand ? setOnHand(list, tick.id, !tick.onHand) : list;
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

function saveErrorToast(error: unknown, text1: string): ToastShowParams {
  const code = (error as { message?: string }).message;
  if (code === "KITCHEN_BASICS_CHANGED") return CHANGED_TOAST;
  if (code === "KITCHEN_BASICS_FULL") {
    return {
      type: "info",
      text1: "That's as many as recipes can use",
      text2: "Untick one you don't have, then try again.",
    };
  }
  return { type: "error", text1, text2: RETRY_HINT };
}
