import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth";

/** The signed-in user's `profiles` row. */
export type Profile = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
};

/** Returns the query for a user's `profiles` row, to load it before a screen needs it. */
export function profileQuery(userId: string) {
  return queryOptions({
    queryKey: ["profile", userId],
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Returns the signed-in user's `profiles` row, or `null` when there is none,
 * under the query key `['profile', userId]`. Reads the user from
 * `useAuthStore` and stays idle while signed out.
 */
export function useProfile() {
  const userId = useAuthStore((s) => s.user?.id ?? null);

  return useQuery({ ...profileQuery(userId ?? ""), enabled: !!userId });
}

/**
 * Returns a mutation that writes `display_name` and `avatar_url` changes to
 * the signed-in user's `profiles` row, then invalidates
 * `['profile', userId]`. Rejects when no one is signed in.
 */
export function useUpdateProfile() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (patch: { display_name?: string | null; avatar_url?: string | null }) => {
      if (!userId) throw new Error("not signed in");
      const { error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile", userId] });
    },
  });
}

/**
 * Returns the first word of a profile's display name, or `null` when the name
 * is blank or missing.
 */
export function firstNameFromProfile(displayName: string | null | undefined): string | null {
  const trimmed = displayName?.trim();
  if (!trimmed) return null;
  const first = trimmed.split(/\s+/)[0];
  return first ?? null;
}
