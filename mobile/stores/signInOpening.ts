import { create } from "zustand";
import type { SignInProvider } from "@/components/sign-in/sign-in-page";

/** Where the sign-in page was when it starts opening onto Home. */
export type SignInOpening = {
  /** The button that was tapped, which opens into Home. */
  provider: SignInProvider;
  /** How long the page had been open, in seconds. */
  pageSeconds: number;
};

type SignInOpeningStore = {
  /** True from the tap until signing in ends, whether it worked or not. */
  isSigningIn: boolean;
  /** Set while the sign-in page opens onto Home. */
  opening: SignInOpening | null;
};

/**
 * Holds how far someone is between tapping a sign-in button and seeing Home,
 * so that the app doesn't leave the sign-in page early.
 */
export const useSignInOpeningStore = create<SignInOpeningStore>(() => ({
  isSigningIn: false,
  opening: null,
}));
