import { Leaf, LogOut, Moon, Trash } from "lucide-react-native";
import { ReactNode } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "@/lib/toast";
import { useAuthStore, firstNameFromMetadata } from "@/stores/auth";
import { useTheme } from "@/hooks/useTheme";
import { firstNameFromProfile, useProfile } from "@/hooks/useProfile";
import { useKitchenBasicsList } from "@/hooks/useKitchenBasicsList";
import { useDeleteAccount } from "@/hooks/useDeleteAccount";
import { allBasics } from "@/lib/kitchen-basics";
import { Card } from "@/components/ui/card";
import { ListRow } from "@/components/ui/list-row";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SectionHeader } from "@/components/ui/section-header";

/**
 * Returns the email with its local part reduced to the first character, such
 * as `b•••@gmail.com`, so the address isn't shown in full on a shared screen.
 */
function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}

/**
 * The Profile tab: the person's name, a way to their spices and staples, the
 * app's appearance setting, sign out and account deletion.
 */
export default function ProfileScreen() {
  const { colors, fonts, fontSize, radius, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const profile = useProfile();
  const deleteAccount = useDeleteAccount();
  const spices = useKitchenBasicsList();
  const onHand = spices.data && allBasics(spices.data).filter((b) => b.onHand).length;

  const displayFirst =
    firstNameFromProfile(profile.data?.display_name) ??
    firstNameFromMetadata(user);
  const displayFull = profile.data?.display_name?.trim() ?? displayFirst ?? null;

  const handleSignOut = () => {
    Alert.alert("Sign out", "Sign out of FreshPlate?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          try {
            await signOut();
          } catch (err) {
            Toast.show({
              type: "error",
              text1: "Sign out failed",
              text2: err instanceof Error ? err.message : "Try again.",
            });
          }
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete account?",
      "This permanently deletes your account and everything in your kitchen: food, cooking history, saved recipes and recipe feed. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: () =>
            deleteAccount.mutate(undefined, {
              onError: (err) =>
                Toast.show({
                  type: "error",
                  text1: "Couldn't delete account",
                  text2: err instanceof Error ? err.message : "Try again.",
                }),
            }),
        },
      ],
    );
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + 16,
        paddingBottom: tabBarHeight + 32,
      }}
    >
      <ScreenHeader title="Profile" style={{ paddingHorizontal: spacing.lg, marginBottom: 18 }} />

      <Card
        style={{
          marginHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
        }}
      >
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: radius.pill,
            backgroundColor: colors.accent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontFamily: fonts.display,
              fontSize: fontSize.largeTitle,
              color: colors.accentInk,
              letterSpacing: -0.5,
            }}
          >
            {(displayFirst ?? user?.email ?? "?").charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              fontFamily: fonts.display,
              fontSize: fontSize.title,
              letterSpacing: -0.4,
              color: colors.text,
            }}
          >
            {displayFull ?? "Set your name"}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              fontFamily: fonts.body,
              fontSize: fontSize.label,
              color: colors.textMuted,
              marginTop: 2,
            }}
          >
            {user?.email ? maskEmail(user.email) : ""}
          </Text>
        </View>
        <Pressable
          onPress={() => router.push("/set-name")}
          accessibilityRole="button"
          accessibilityLabel="Edit name"
          hitSlop={8}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <Text
            style={{
              fontFamily: fonts.bodyStrong,
              fontSize: fontSize.caption,
              color: colors.textMuted,
            }}
          >
            Edit
          </Text>
        </Pressable>
      </Card>

      <Section title="Kitchen">
        <ListRow
          leading={<Leaf size={16} color={colors.text} />}
          label="Spices and staples"
          value={onHand === undefined ? undefined : String(onHand)}
          accessibilityLabel={
            onHand === undefined ? "Spices and staples" : `Spices and staples, ${onHand} on hand`
          }
          onPress={() => router.push("/spices")}
        />
      </Section>

      <Section title="App">
        <ListRow
          leading={<Moon size={16} color={colors.text} />}
          label="Appearance"
          value="Matches your device"
        />
        <ListRow
          leading={<LogOut size={16} color={colors.crit} />}
          label="Sign out"
          tone="crit"
          onPress={handleSignOut}
        />
        <ListRow
          leading={<Trash size={16} color={colors.crit} />}
          label={deleteAccount.isPending ? "Deleting…" : "Delete account"}
          tone="crit"
          onPress={deleteAccount.isPending ? undefined : handleDeleteAccount}
        />
      </Section>

      <Text
        style={{
          textAlign: "center",
          fontFamily: fonts.body,
          fontSize: fontSize.caption,
          color: colors.textSubtle,
          marginTop: 18,
        }}
      >
        FreshPlate · v0.1
      </Text>
    </ScrollView>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
      <SectionHeader
        title={title}
        style={{ paddingHorizontal: 4, marginBottom: 10 }}
      />
      <Card style={{ padding: spacing.rowPad }}>{children}</Card>
    </View>
  );
}
