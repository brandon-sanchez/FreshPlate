import type { KitchenBasicsList } from "@/lib/kitchen-basics";

type Request = "read" | "tick" | "arrange";

type Answer = { data: unknown; error: { message: string } | null };

type ArrangeArgs = {
  p_revision: number;
  p_groups: {
    id: string;
    name: string;
    basics: { id: string; name: string; on_hand: boolean }[];
  }[];
};

const FULL: Answer = { data: null, error: { message: "KITCHEN_BASICS_FULL" } };
const LOST: Answer = { data: null, error: { message: "Network request failed" } };

/**
 * An in-memory stand-in for the Supabase calls behind the spice list. It keeps
 * the rules of `arrange_kitchen_basics` and `limit_kitchen_basics`: a stale
 * revision is refused, rows missing from the payload are deleted, `on_hand`
 * counts only for rows the save adds, and a write that ticks an item is refused
 * when it would leave more than `maxOnHand` on hand.
 */
export function fakeKitchenBasics(initial: KitchenBasicsList, { maxOnHand = 60 } = {}) {
  let list = initial;
  let revision = 7;
  let failure = { message: "", times: 0 };
  let losesNextAnswer = false;
  let gate: Promise<void> | null = null;
  const answerGates = new Map<Request, Promise<void>>();
  const writes: string[] = [];

  async function answer(request: Request, run: () => Answer): Promise<Answer> {
    await gate;
    if (failure.times > 0) {
      failure.times -= 1;
      return { data: null, error: { message: failure.message } };
    }
    const result = run();
    await answerGates.get(request);
    if (request === "read" || !losesNextAnswer) return result;
    losesNextAnswer = false;
    return LOST;
  }

  function holdUntilReleased(): [held: Promise<void>, release: () => void] {
    let release!: () => void;
    return [new Promise((resolve) => (release = resolve)), release];
  }

  function save(next: KitchenBasicsList, ticks: boolean): boolean {
    const onHand = next.flatMap((g) => g.basics).filter((b) => b.onHand).length;
    if (ticks && onHand > maxOnHand) return false;
    list = next;
    return true;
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
    const next = list.map((group) => ({
      ...group,
      basics: group.basics.map((b) => (b.id === id ? { ...b, onHand } : b)),
    }));
    if (!save(next, onHand)) return FULL;
    if (found) writes.push(`${onHand ? "tick" : "untick"} ${id}`);
    return { data: found ? [{ id }] : [], error: null };
  }

  function arrange({ p_revision, p_groups }: ArrangeArgs): Answer {
    if (p_revision !== revision) {
      return { data: null, error: { message: "KITCHEN_BASICS_CHANGED" } };
    }
    const onHand = new Map(list.flatMap((g) => g.basics.map((b) => [b.id, b.onHand] as const)));
    const next = p_groups.map((group) => ({
      id: group.id,
      name: group.name,
      basics: group.basics.map((b) => ({
        id: b.id,
        name: b.name,
        onHand: onHand.get(b.id) ?? b.on_hand,
      })),
    }));
    const addsTicked = p_groups.some((g) => g.basics.some((b) => b.on_hand && !onHand.has(b.id)));
    if (!save(next, addsTicked)) return FULL;
    writes.push("arrange");
    revision += 1;
    return { data: revision, error: null };
  }

  return {
    supabase: {
      from: (_table: string) => ({
        select: (_columns: string) => ({
          eq: (_column: string, _id: string) => ({ single: () => answer("read", readHousehold) }),
        }),
        update: ({ on_hand }: { on_hand: boolean }) => ({
          eq: (_column: string, id: string) => ({
            select: (_columns: string) => answer("tick", () => tick(id, on_hand)),
          }),
        }),
      }),
      rpc: (_name: string, args: ArrangeArgs) => answer("arrange", () => arrange(args)),
    },
    stored: () => list,
    writes,
    failNext(message: string, times = 1) {
      failure = { message, times };
    },
    storeNextWriteButReportFailure() {
      losesNextAnswer = true;
    },
    hold(): () => void {
      const [held, release] = holdUntilReleased();
      gate = held;
      return () => {
        gate = null;
        release();
      };
    },
    holdAnswers(request: Request): () => void {
      const [held, release] = holdUntilReleased();
      answerGates.set(request, held);
      return () => {
        answerGates.delete(request);
        release();
      };
    },
    changeElsewhere(change: (list: KitchenBasicsList) => KitchenBasicsList) {
      list = change(list);
      revision += 1;
    },
  };
}
