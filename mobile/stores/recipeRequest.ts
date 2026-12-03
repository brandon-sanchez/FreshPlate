import { create } from "zustand";

type RecipeRequestState = {
  /**
   * What the cook asked for, trimmed, or `null` when nothing is waiting. The
   * Recipes screen generates it and clears it.
   */
  pending: string | null;
  /** Hands a request to the Recipes screen. Blank text is ignored. */
  submit: (text: string) => void;
  /** Drops the waiting request. */
  clear: () => void;
};

/**
 * Carries a recipe request typed outside the Recipes screen, such as in
 * Home's prompt card, to the Recipes screen, which starts a feed with it.
 *
 * The request lives in memory only. A store carries it instead of a route
 * param because a tab keeps its params after the first visit, so a param
 * would replay the request each time the tab is reopened.
 */
export const useRecipeRequestStore = create<RecipeRequestState>((set) => ({
  pending: null,
  submit: (text) => {
    const request = text.trim();
    if (request) set({ pending: request });
  },
  clear: () => set({ pending: null }),
}));
