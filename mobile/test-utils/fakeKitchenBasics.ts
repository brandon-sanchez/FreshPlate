import type { KitchenBasicsList } from "@/lib/kitchen-basics";

type Answer = { data: unknown; error: { message: string } | null };

type ArrangeArgs = {
  p_revision: number;
  p_groups: {
    id: string;
    name: string;
    basics: { id: string; name: string; on_hand: boolean }[];
  }[];
};

/**
 * An in-memory stand-in for the Supabase calls behind the spice list. It keeps
 * the rules of `arrange_kitchen_basics`: a stale revision is refused, rows
 * missing from the payload are deleted, and `on_hand` counts only for rows the
 * save adds.
 */
export function fakeKitchenBasics(initial: KitchenBasicsList) {
  let list = initial;
  let revision = 7;
  let failure: string | null = null;
  let gate: Promise<void> | null = null;
  const writes: string[] = [];

  async function answer(run: () => Answer): Promise<Answer> {
    await gate;
    if (failure === null) return run();
    const message = failure;
    failure = null;
    return { data: null, error: { message } };
  }

  function readHousehold(): Answer {
    const groups = list
      .map((group, position) => ({
        id: group.id,
        name: group.name,
        position,
        kitchen_basics: group.basics
          .map((b, at) => ({ id: b.id, name: b.name, on_hand: b.onHand, position: at }))
          .reverse(),
      }))
      .reverse();
    return {
      data: { kitchen_basics_revision: revision, kitchen_basic_groups: groups },
      error: null,
    };
  }

  function tick(id: string, onHand: boolean): Answer {
    const found = list.some((group) => group.basics.some((b) => b.id === id));
    if (found) writes.push(`${onHand ? "tick" : "untick"} ${id}`);
    list = list.map((group) => ({
      ...group,
      basics: group.basics.map((b) => (b.id === id ? { ...b, onHand } : b)),
    }));
    return { data: found ? [{ id }] : [], error: null };
  }

  function arrange({ p_revision, p_groups }: ArrangeArgs): Answer {
    if (p_revision !== revision) {
      return { data: null, error: { message: "KITCHEN_BASICS_CHANGED" } };
    }
    const onHand = new Map(list.flatMap((g) => g.basics.map((b) => [b.id, b.onHand] as const)));
    writes.push("arrange");
    revision += 1;
    list = p_groups.map((group) => ({
      id: group.id,
      name: group.name,
      basics: group.basics.map((b) => ({
        id: b.id,
        name: b.name,
        onHand: onHand.get(b.id) ?? b.on_hand,
      })),
    }));
    return { data: revision, error: null };
  }

  return {
    supabase: {
      from: (_table: string) => ({
        select: (_columns: string) => ({
          eq: (_column: string, _id: string) => ({ single: () => answer(readHousehold) }),
        }),
        update: ({ on_hand }: { on_hand: boolean }) => ({
          eq: (_column: string, id: string) => ({
            select: (_columns: string) => answer(() => tick(id, on_hand)),
          }),
        }),
      }),
      rpc: (_name: string, args: ArrangeArgs) => answer(() => arrange(args)),
    },
    stored: () => list,
    writes,
    failNext(message: string) {
      failure = message;
    },
    hold(): () => void {
      let release!: () => void;
      gate = new Promise((resolve) => (release = resolve));
      return () => {
        gate = null;
        release();
      };
    },
    changeElsewhere(change: (list: KitchenBasicsList) => KitchenBasicsList) {
      list = change(list);
      revision += 1;
    },
  };
}
