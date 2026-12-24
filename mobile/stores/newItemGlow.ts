import { create } from "zustand";

type NewItemGlowState = {
  /** The just-added batch whose card glows, or `null` when no card does. */
  lotId: string | null;
  /**
   * Makes the card that holds this batch glow once. A card that isn't on
   * screen within `waitMs` milliseconds doesn't glow.
   */
  play: (lotId: string, waitMs: number) => void;
  /** Stops the wait. The card calls it as its glow starts. */
  start: () => void;
  /** Ends this batch's glow. Does nothing once another batch has replaced it. */
  end: (lotId: string) => void;
};

let wait: ReturnType<typeof setTimeout> | undefined;

/** Holds the one just-added batch whose inventory card glows. */
export const useNewItemGlowStore = create<NewItemGlowState>((set, get) => ({
  lotId: null,
  play: (lotId, waitMs) => {
    clearTimeout(wait);
    set({ lotId });
    wait = setTimeout(() => get().end(lotId), waitMs);
  },
  start: () => clearTimeout(wait),
  end: (lotId) => {
    if (get().lotId !== lotId) return;
    clearTimeout(wait);
    set({ lotId: null });
  },
}));
