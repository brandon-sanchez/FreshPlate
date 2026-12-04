import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteAccount } from "@/lib/account-api";
import { clearRecipeFeedMemory } from "@/lib/recipe-feed-memory";
import { useActiveCookStore } from "@/stores/activeCook";
import { useAuthStore } from "@/stores/auth";

async function forgetAccountOnDevice(): Promise<void> {
  const { user, signOut } = useAuthStore.getState();
  if (user) {
    await useActiveCookStore
      .getState()
      .forgetUser(user.id)
      .catch((error) =>
        console.warn("Failed to clear saved cooking progress:", error),
      );
  }
  await clearRecipeFeedMemory();
  // The server already revoked every session, so only this device's remains.
  await signOut("local").catch((error) =>
    console.warn("Failed to sign out after deleting the account:", error),
  );
}

/**
 * Returns a mutation that permanently deletes the signed-in user's account
 * through `DELETE /api/me`.
 *
 * Only the server call can fail the mutation, and calling it again after a
 * failure is safe. After a success the hook removes the user's cooking
 * progress and feed memory from the device, signs out locally and clears the
 * whole TanStack Query cache. The auth store's session then becomes null, so
 * the root layout opens Login.
 */
export function useDeleteAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteAccount,
    onSuccess: async () => {
      await forgetAccountOnDevice();
      queryClient.clear();
    },
  });
}
