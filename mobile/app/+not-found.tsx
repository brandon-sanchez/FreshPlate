import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import EmptyState, { EmptyStateIcon } from "@/components/EmptyState";
import { useTheme } from "@/hooks/useTheme";

/** Shown for a link or route the app doesn't have, with a way back to Home. */
export default function NotFoundScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: "Not found" }} />
      <EmptyState
        icon={
          <EmptyStateIcon>
            <Feather name="compass" size={24} color={colors.accent} />
          </EmptyStateIcon>
        }
        title="This page doesn't exist"
        message="The link may be out of date. Head back to your kitchen."
        ctaLabel="Go to Home"
        onCtaPress={() => router.replace("/")}
      />
    </View>
  );
}
