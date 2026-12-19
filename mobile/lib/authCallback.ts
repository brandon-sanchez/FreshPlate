import * as Linking from "expo-linking";

/**
 * Returns the URL Supabase sends Google sign-in back to:
 * `freshplate://auth/callback` in builds and
 * `exp://<metro host>:<port>/--/auth/callback` in Expo Go. Supabase only
 * redirects to URLs on its Auth → URL Configuration allow-list.
 */
export function authCallbackUrl(): string {
  return Linking.createURL("auth/callback");
}

/** Reports whether a deep link is the sign-in callback. */
export function isAuthCallback(url: string): boolean {
  return url.startsWith(authCallbackUrl());
}
