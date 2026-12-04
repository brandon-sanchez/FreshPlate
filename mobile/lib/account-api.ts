import { apiFetch } from "@/lib/api";

/**
 * Deletes the signed-in user's account and all of their data, calling
 * `DELETE /api/me` with the session JWT. Safe to repeat after a success.
 *
 * @throws {@link ApiError} with status 401 when the session is invalid, and
 * 503 when the server could not confirm the deletion.
 */
export async function deleteAccount(): Promise<void> {
  await apiFetch<null>("/api/me", { method: "DELETE" });
}
