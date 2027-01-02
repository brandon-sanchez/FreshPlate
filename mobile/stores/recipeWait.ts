import type { RefObject } from "react";
import type { ViewInstance } from "react-native";
import { create, type StoreApi } from "zustand";
import type { WaitStep } from "@/lib/wait-plan";
import type { RecipeSuggestion } from "@/types/recipes";

/** How a wait ended, and when its ending starts in seconds into the wait. */
export type WaitEnding = { at: number } & (
  | {
      kind: "served";
      /** The first recipe, which the chef serves. */
      recipe: RecipeSuggestion;
      /** That recipe's photo on its card in the Recipes tab. */
      photoRef?: RefObject<ViewInstance | null>;
    }
  | {
      kind: "failed";
      retry: () => void;
      /** True when the cook has already watched it, so only its last moment shows. */
      alreadyShown: boolean;
    }
);

/** One wait for recipes. */
export type RecipeWaitState = {
  /** When the wait began, in epoch milliseconds. */
  startedAt: number;
  /** The words and food to show, one step per toss. */
  steps: readonly WaitStep[];
  /** `null` while the chef cooks. */
  ending: WaitEnding | null;
};

type RecipeWaitStore = {
  /** The wait going on, or `null` when there is none to show. */
  wait: RecipeWaitState | null;
  /**
   * True while the dark kitchen fills the Recipes tab, so what floats above
   * it can match.
   */
  kitchenShown: boolean;
  /** Starts a wait, replacing the last one. */
  begin: (wait: Omit<RecipeWaitState, "ending">) => void;
  /** Ends the wait that began at `startedAt`. Ignored when it already ended or was replaced. */
  end: (startedAt: number, ending: WaitEnding) => void;
  /** Drops the wait that began at `startedAt`, so no tab shows it. Ignored when it was replaced. */
  clear: (startedAt: number) => void;
  /** Drops the wait that began at `startedAt`, unless its recipes have arrived. */
  abandon: (startedAt: number) => void;
  setKitchenShown: (shown: boolean) => void;
};

/**
 * Shares the wait for recipes between the Recipes tab, which runs it, and the
 * small chef on the other tabs, so both show the same moment. Kept in memory
 * only.
 */
export const useRecipeWaitStore = create<RecipeWaitStore>((set) => ({
  wait: null,
  kitchenShown: false,
  begin: (wait) => set({ wait: { ...wait, ending: null } }),
  end: (startedAt, ending) =>
    set(({ wait }) =>
      wait?.startedAt === startedAt && !wait.ending
        ? { wait: { ...wait, ending } }
        : {},
    ),
  clear: (startedAt) =>
    set(({ wait }) => (wait?.startedAt === startedAt ? { wait: null } : {})),
  abandon: (startedAt) =>
    set(({ wait }) =>
      wait?.startedAt === startedAt && wait.ending?.kind !== "served"
        ? { wait: null }
        : {},
    ),
  setKitchenShown: (kitchenShown) => set({ kitchenShown }),
}));

type AuthScope = { user: { id: string } | null; householdId: string | null };

/**
 * Drops a wait whose recipes have arrived when `authStore` moves to another
 * user or household, so the next one never sees or hears about them. Returns
 * a function that stops watching.
 */
export function bindRecipeWaitAuthLifecycle(
  authStore: Pick<StoreApi<AuthScope>, "subscribe">,
): () => void {
  return authStore.subscribe((state, previous) => {
    const sameScope =
      state.user?.id === previous.user?.id &&
      state.householdId === previous.householdId;
    const { wait, clear } = useRecipeWaitStore.getState();
    if (!sameScope && wait?.ending?.kind === "served") clear(wait.startedAt);
  });
}
