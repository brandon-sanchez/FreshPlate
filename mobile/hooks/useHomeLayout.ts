import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Toast from "@/lib/toast";
import { supabase } from "@/lib/supabase";
import type { SavedHomeLayout } from "@/lib/home-layout";
import { useAuthStore } from "@/stores/auth";

function homeLayoutKey(userId: string | null) {
  return ["home_layout", userId] as const;
}

/**
 * Returns the signed-in user's saved Home layout.
 *
 * Reads `home_layouts.layout` under the key `['home_layout', userId]` and stays
 * idle until the auth store has a user. The data is the stored JSON as is, or
 * `null` when the user has never saved a layout; pass it to
 * `resolveHomeLayout`, which tolerates any value.
 */
export function useHomeLayout() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return useQuery({
    queryKey: homeLayoutKey(userId),
    enabled: userId !== null,
    queryFn: async (): Promise<unknown> => {
      const { data, error } = await supabase
        .from("home_layouts")
        .select("layout")
        .eq("user_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data?.layout ?? null;
    },
  });
}

/**
 * Returns a mutation that saves the signed-in user's Home layout.
 *
 * Upserts the user's `home_layouts` row and writes the new layout into
 * `['home_layout', userId]` at once, so Home redraws before the save finishes.
 * On failure it restores the previous layout and shows a connection toast. The
 * key is refetched when the save settles. With no signed-in user the mutation
 * fails without upserting the row.
 */
export function useSaveHomeLayout() {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const queryClient = useQueryClient();
  const key = homeLayoutKey(userId);
  return useMutation<void, Error, SavedHomeLayout, { previous: unknown }>({
    mutationFn: async (layout) => {
      if (userId === null) throw new Error("not signed in");
      const { error } = await supabase
        .from("home_layouts")
        .upsert({ user_id: userId, layout }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onMutate: async (layout) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(key, layout);
      return { previous };
    },
    onError: (_error, _layout, context) => {
      queryClient.setQueryData(key, context?.previous ?? null);
      Toast.show({
        type: "error",
        text1: "Couldn't save your Home layout",
        text2: "Check your connection and try again.",
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
