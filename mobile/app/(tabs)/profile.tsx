import { ReactNode, Ref, useRef } from "react";
import { Alert, Pressable, ScrollView, Text, View, type ScrollViewInstance, type ViewInstance } from "react-native";
import { useRouter } from "expo-router";
import { useBottomTabBarHeight } from "expo-router/js-tabs";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "@/lib/api";
import { RETRY_HINT } from "@/lib/lotRpc";
import Toast from "@/lib/toast";
import { useAuthStore, firstNameFromMetadata } from "@/stores/auth";
import { useTheme } from "@/hooks/useTheme";
import { firstNameFromProfile, useProfile } from "@/hooks/useProfile";
import { useScrollAboveKeyboard } from "@/hooks/useScrollAboveKeyboard";
import { useDeleteAccount } from "@/hooks/useDeleteAccount";
import KitchenBasicsEditor from "@/components/kitchen-basics-editor";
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
 * The Profile tab: the person's name, their kitchen basics, the app's
 * appearance setting, sign out and account deletion.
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
  const scrollRef = useRef<ScrollViewInstance>(null);
  const basicsCardRef = useRef<ViewInstance>(null);
  const basicsKeyboard = useScrollAboveKeyboard(
    scrollRef,
    basicsCardRef,
    spacing.gap,
  );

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
          } catch {
            Toast.show({
              type: "error",
              text1: "Sign out failed",
              text2: RETRY_HINT,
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
                  text2: err instanceof ApiError ? err.message : RETRY_HINT,
                }),
            }),
        },
      ],
    );
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + 16,
        paddingBottom: tabBarHeight + 32,
      }}
      // Insets the scroll view by the keyboard's height on iOS and scrolls the
      // focused field, such as "Add a basic", above the keyboard.
      automaticallyAdjustKeyboardInsets
      // Lets the Add button take the first tap while the keyboard is open.
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <ScreenHeader title="Profile" style={{ paddingHorizontal: 20, marginBottom: 18 }} />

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

      <Section
        title="Kitchen basics"
        subtitle="Recipes can always use these. Cooking deducts one only when your kitchen also tracks it."
        cardRef={basicsCardRef}
        cardTestID="kitchen-basics-card"
      >
        <KitchenBasicsEditor
          onInputFocus={basicsKeyboard.onFocus}
          onInputBlur={basicsKeyboard.onBlur}
        />
      </Section>

      <Section title="App">
        <ListRow
          leading={<FontAwesome name="moon-o" size={16} color={colors.text} />}
          label="Appearance"
          value="Matches your device"
        />
        <ListRow
          leading={<FontAwesome name="sign-out" size={16} color={colors.crit} />}
          label="Sign out"
          tone="crit"
          onPress={handleSignOut}
        />
        <ListRow
          leading={<FontAwesome name="trash-o" size={16} color={colors.crit} />}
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
  subtitle,
  cardRef,
  cardTestID,
  children,
}: {
  title: string;
  subtitle?: string;
  cardRef?: Ref<ViewInstance>;
  cardTestID?: string;
  children: ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        style={{ paddingHorizontal: 4, marginBottom: 10 }}
      />
      <View ref={cardRef} testID={cardTestID}>
        <Card style={{ padding: spacing.rowPad }}>{children}</Card>
      </View>
    </View>
  );
}
