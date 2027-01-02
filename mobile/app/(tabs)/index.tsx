import ActiveCookBanner from "@/components/active-cook-banner";
import type { QueryStatus } from "@tanstack/react-query";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBottomTabBarHeight } from "expo-router/js-tabs";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { fontSize, radius } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { firstNameFromMetadata, useAuthStore } from "@/stores/auth";
import { firstNameFromProfile, useProfile } from "@/hooks/useProfile";
import { useHomeLayout } from "@/hooks/useHomeLayout";
import { useHomeData } from "@/components/home/home-data";
import { useOpeningRise } from "@/components/sign-in/sign-in-opening";
import HomePrompt from "@/components/home/home-prompt";
import HomeRows from "@/components/home/home-rows";
import HomeListSkeleton from "@/components/home-list-skeleton";
import { SkeletonBar, SkeletonPulse } from "@/components/skeleton";
import ErrorState from "@/components/ErrorState";
import EmptyState from "@/components/EmptyState";

const STATUS_BAR_BACKDROP_INDEX = [0];
const NAME_LINE_HEIGHT = 38;

/**
 * Shows the Home tab: a greeting, a recipe request prompt, inventory stats,
 * and the foods that are expired or need using soon.
 */
export default function HomeScreen() {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const user = useAuthStore((s) => s.user);
  const profile = useProfile();
  const data = useHomeData();
  const layout = useHomeLayout();

  const resolvedName =
    firstNameFromProfile(profile.data?.display_name) ??
    firstNameFromMetadata(user);
  const greeting = greetingFor(new Date().getHours());
  const greetingRise = useOpeningRise("greetingRises");
  const nameRise = useOpeningRise("nameRises");

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: tabBarHeight + 24 }}
      stickyHeaderIndices={STATUS_BAR_BACKDROP_INDEX}
    >
      {/* Stays under the status bar, so rows that scroll up pass behind an
          opaque strip instead of showing through the clock. */}
      <View
        testID="status-bar-backdrop"
        style={{ height: insets.top, backgroundColor: colors.bg }}
      />
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 26,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <View style={{ flex: 1 }}>
          <Animated.Text
            style={[
              {
                fontFamily: fonts.body,
                fontSize: fontSize.callout,
                letterSpacing: 0.2,
                color: colors.textMuted,
              },
              greetingRise,
            ]}
          >
            Good {greeting},
          </Animated.Text>
          <Animated.View style={nameRise}>
            <NameLine
              name={resolvedName}
              status={profile.status}
              onSetName={() => router.push("/set-name")}
            />
          </Animated.View>
        </View>
        <Pressable
          onPress={() => router.push("/(tabs)/profile")}
          accessibilityRole="button"
          accessibilityLabel="Profile"
          style={{
            width: 38,
            height: 38,
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceAlt,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <FontAwesome name="bell" size={15} color={colors.textMuted} />
        </Pressable>
      </View>

      <ActiveCookBanner style={{ marginHorizontal: 16, marginTop: 18 }} />

      <View style={{ paddingHorizontal: 16, paddingTop: 30 }}>
        <HomePrompt />
      </View>

      {data.kitchen.status === "pending" || layout.isLoading ? (
        <HomeListSkeleton />
      ) : data.kitchen.status === "error" ? (
        <ErrorState onRetry={data.kitchen.refetch} />
      ) : (
        <HomeRows
          data={data}
          savedLayout={layout.data ?? null}
          empty={
            <View style={{ paddingTop: 12 }}>
              <EmptyState
                icon={<FontAwesome name="check-circle" size={36} color={colors.ok} />}
                title="Your fridge is in good shape"
                message="Nothing needs a look. Add items as you shop to keep track."
              />
            </View>
          }
        />
      )}
    </ScrollView>
  );
}

function NameLine({
  name,
  status,
  onSetName,
}: {
  name: string | null;
  status: QueryStatus;
  onSetName: () => void;
}) {
  const { colors, fonts } = useTheme();
  const nameStyle = {
    fontFamily: fonts.display,
    fontSize: fontSize.display,
    lineHeight: NAME_LINE_HEIGHT,
    letterSpacing: -0.7,
    marginTop: 4,
  };

  // Waits for the profile even when OAuth metadata already has a name,
  // because a name set in the app wins and would replace it a moment later.
  if (status === "pending") {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Loading your name"
        accessibilityState={{ busy: true }}
      >
        <SkeletonPulse style={{ height: NAME_LINE_HEIGHT, marginTop: 4, justifyContent: "center" }}>
          <SkeletonBar width={140} height={28} radius={8} />
        </SkeletonPulse>
      </View>
    );
  }
  if (name) {
    return <Text style={[nameStyle, { color: colors.text }]}>{name}</Text>;
  }
  // A failed load does not mean the name is unset, so offer no link.
  if (status === "error") {
    return <View style={{ height: NAME_LINE_HEIGHT, marginTop: 4 }} />;
  }
  return (
    <Pressable onPress={onSetName}>
      <Text style={[nameStyle, { color: colors.accent, textDecorationLine: "underline" }]}>
        Set your name
      </Text>
    </Pressable>
  );
}

function greetingFor(hour: number): string {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}
