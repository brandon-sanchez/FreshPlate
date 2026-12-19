import { isAuthCallback } from "@/lib/authCallback";

/**
 * Returns an empty path for the sign-in callback, which expo-router skips
 * instead of opening an unknown screen, and every other path unchanged.
 */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  return isAuthCallback(path) ? "" : path;
}
