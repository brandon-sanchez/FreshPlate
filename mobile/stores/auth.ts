import { create } from "zustand";
import { Platform } from "react-native";
import { Session, User } from "@supabase/supabase-js";
import * as WebBrowser from "expo-web-browser";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Linking from "expo-linking";
import { authCallbackUrl, isAuthCallback } from "@/lib/authCallback";
import { supabase } from "@/lib/supabase";

/**
 * Extracts session tokens from an OAuth callback URL.
 *
 * After Google/Apple auth, Supabase redirects to something like:
 *   freshplate://auth/callback#access_token=eyJ...&refresh_token=abc...
 *
 * The "#" separates the base URL from the "fragment" containing the tokens.
 * (Similar to Python's urllib.parse.parse_qs() for query strings.)
 */
function extractSessionFromUrl(url: string) {
  const hashPart = url.split("#")[1];
  if (!hashPart) return null;

  // URLSearchParams parses key=value pairs (like Python's dict(parse_qsl(...)))
  const params = new URLSearchParams(hashPart);
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");

  if (!access_token || !refresh_token) return null;
  return { access_token, refresh_token };
}

// Store Type Definition
type AuthState = {
  session: Session | null;
  user: User | null;
  householdId: string | null;
  isLoading: boolean;
  initialize: () => void;
  /**
   * Signs in with Google in a browser. Resolves to `true` once the session
   * and household are in the store, or `false` when someone closes the
   * browser. Rejects when signing in or loading the household fails.
   */
  signInWithGoogle: () => Promise<boolean>;
  /**
   * Signs in with Apple's own sheet, and saves the name Apple shares the
   * first time. Resolves and rejects like `signInWithGoogle`.
   */
  signInWithApple: () => Promise<boolean>;
  /**
   * Signs out. `"global"`, the default, also revokes the user's sessions on
   * other devices; `"local"` only forgets this device's session.
   */
  signOut: (scope?: "global" | "local") => Promise<void>;
};

/**
 * Best-effort first name from OAuth provider metadata.
 * Google sets `given_name`/`full_name`/`name`; Apple writes `full_name` on first auth
 * (after we persist it). Returns null if nothing usable was supplied — caller should
 * fall back to the profiles.display_name column or prompt the user.
 */
export function firstNameFromMetadata(user: User | null): string | null {
  if (!user) return null;
  const meta = user.user_metadata ?? {};
  const given = (meta.given_name as string | undefined)?.trim();
  if (given) return given;
  const full =
    (meta.full_name as string | undefined)?.trim() ||
    (meta.name as string | undefined)?.trim();
  if (full) {
    const first = full.split(/\s+/)[0];
    if (first) return first;
  }
  return null;
}

/**
 * Returns the user's household_id.
 * - `string` — household found.
 * - `null` — no row (permanent broken: signup trigger failed).
 * - throws  — DB / network error (transient: caller decides).
 */
async function loadHouseholdId(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("household_members")
    .select("household_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  return data?.household_id ?? null;
}

const SIGNED_OUT = {
  session: null,
  user: null,
  householdId: null,
  isLoading: false,
} as const;

async function enterHouseholdOrSignOut(session: Session) {
  try {
    const householdId = await loadHouseholdId(session.user.id);
    if (householdId === null) throw new Error("The account has no household");
    useAuthStore.setState({
      session,
      user: session.user,
      householdId,
      isLoading: false,
    });
  } catch (error) {
    useAuthStore.setState(SIGNED_OUT);
    await supabase.auth.signOut();
    throw error;
  }
}

async function followSession(session: Session | null) {
  if (!session?.user) {
    useAuthStore.setState(SIGNED_OUT);
    return;
  }
  try {
    await enterHouseholdOrSignOut(session);
  } catch (error) {
    console.error("Failed to load household:", error);
  }
}

async function askApple() {
  try {
    return await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return null;
    throw error;
  }
}

let initialized = false;

/**
 * Holds the Supabase session, user and household id. `initialize` restores
 * the saved session and follows auth changes, and signs out a user whose
 * household is missing or fails to load. `isLoading` stays `true` until the
 * first session check settles.
 */
export const useAuthStore = create<AuthState>(() => ({
  session: null,
  user: null,
  householdId: null,
  isLoading: true, // starts true — we haven't checked for a saved session yet

  initialize: () => {
    if (initialized) return;
    initialized = true;

    void supabase.auth
      .getSession()
      .then(({ data: { session } }) => followSession(session));

    supabase.auth.onAuthStateChange((_event, session) => {
      void followSession(session);
    });
  },

  // Google OAuth Flow
  signInWithGoogle: async () => {
    const callbackUrl = authCallbackUrl();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callbackUrl,
        skipBrowserRedirect: true,
        // Without this, Google reuses the browser's last account and skips its picker.
        queryParams: { prompt: "select_account" },
      },
    });

    if (error) throw error;
    if (!data.url) throw new Error("No OAuth URL returned");

    const redirectUrl = await new Promise<string | null>((resolve) => {
      let settled = false;

      const finish = (url: string | null) => {
        if (settled) return;
        settled = true;
        subscription.remove();
        // Android has no auth session to dismiss, and expo-web-browser throws there.
        if (Platform.OS !== "android") WebBrowser.dismissAuthSession();
        resolve(url);
      };

      const subscription = Linking.addEventListener("url", ({ url }) => {
        if (isAuthCallback(url)) finish(url);
      });

      WebBrowser.openAuthSessionAsync(data.url, callbackUrl).then((result) => {
        finish(result.type === "success" ? result.url : null);
      });
    });

    if (!redirectUrl) return false;

    const tokens = extractSessionFromUrl(redirectUrl);
    if (!tokens) return false;

    const { data: entered, error: sessionError } =
      await supabase.auth.setSession(tokens);
    if (sessionError) throw sessionError;
    if (!entered.session) throw new Error("No session for the Google account");
    await enterHouseholdOrSignOut(entered.session);
    return true;
  },

  //  Apple Sign-In
  signInWithApple: async () => {
    // Uses a native iOS dialog — no browser needed.
    // The login screen hides this button on Android since it's iOS-only.
    const credential = await askApple();
    if (!credential) return false;

    if (!credential.identityToken) {
      throw new Error("No identity token from Apple");
    }

    // Exchange the Apple token for a Supabase session.
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
    });

    if (error) throw error;

    // Apple only returns fullName on the *first* sign-in. Persist it immediately
    // so future sessions don't lose access to the user's real name. Don't let a
    // profile-write failure tank the whole sign-in — the user can edit later.
    const given = credential.fullName?.givenName?.trim();
    const family = credential.fullName?.familyName?.trim();
    if (given && data.user) {
      const displayName = [given, family].filter(Boolean).join(" ");
      try {
        await supabase
          .from("profiles")
          .update({ display_name: displayName })
          .eq("id", data.user.id);
      } catch (err) {
        console.warn("Failed to persist Apple display_name:", err);
      }
    }
    await enterHouseholdOrSignOut(data.session);
    return true;
  },

  signOut: async (scope) => {
    const { error } = await supabase.auth.signOut({ scope });
    if (error) throw error;
  },
}));
