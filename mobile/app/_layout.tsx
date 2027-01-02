import FontAwesome from "@expo/vector-icons/FontAwesome";
import { ThemeProvider } from "expo-router/react-navigation";
import { useFonts } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { useReducedMotion } from "react-native-reanimated";

import { useColorScheme } from "react-native";
import { useAuthStore } from "@/stores/auth";
import { Inter_400Regular, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ToastHost } from "@/components/toastConfig";
import { navigationTheme, stackHeaderOptions } from "@/lib/navigation-theme";
import { tabBarTop } from "@/components/glass-tab-bar";
import { bindActiveCookAuthLifecycle } from "@/stores/activeCook";
import { bindRecipeWaitAuthLifecycle } from "@/stores/recipeWait";
import SignInOpeningStage from "@/components/sign-in/sign-in-opening";
import { useSignInOpeningStore } from "@/stores/signInOpening";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      retry: 1,
    },
  },
});

// Re-export ErrorBoundary so Expo Router can catch rendering crashes in this layout.
export { ErrorBoundary } from "expo-router";

/** Keeps the tab group beneath any screen a deep link opens, so it can go back. */
export const unstable_settings = {
  anchor: "(tabs)",
};

// Keep the splash screen visible until fonts are loaded.
SplashScreen.preventAutoHideAsync();

/**
 * Keeps the splash screen up until the app's fonts load, then renders the
 * navigation stack inside the app's providers.
 */
export default function RootLayout() {
  // useFonts returns [loaded: boolean, error: Error | null]
  const [loaded, error] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
    ...FontAwesome.font,
    Inter_400Regular,
    Inter_600SemiBold,
    Fraunces_500Medium,
  });

  // If font loading fails, throw so ErrorBoundary catches it
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  // Once fonts are ready, hide the splash screen
  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  // Show nothing until fonts load (splash screen is still visible)
  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

function SafeAreaToast() {
  const insets = useSafeAreaInsets();
  const onTabs = useSegments()[0] === "(tabs)";

  return (
    <ToastHost bottomInset={onTabs ? tabBarTop(insets.bottom) : insets.bottom} />
  );
}

//  Navigation + Auth Guard
function RootLayoutNav() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => bindActiveCookAuthLifecycle(), []);
  useEffect(() => bindRecipeWaitAuthLifecycle(useAuthStore), []);

  // Pull auth state from our Zustand store (each selector grabs one field)
  const session = useAuthStore((s) => s.session);
  const isLoading = useAuthStore((s) => s.isLoading);
  const initialize = useAuthStore((s) => s.initialize);
  const isLeavingSignIn = useSignInOpeningStore(
    (s) => s.isSigningIn || s.opening !== null,
  );
  const reducedMotion = useReducedMotion();

  // On app start: check for a saved session and set up the auth listener.
  useEffect(() => {
    initialize();
  }, [initialize]);

  // Auth guard — redirects users whenever session or route changes.
  // Protects the main app from unauthenticated access.
  useEffect(() => {
    if (isLoading) return; // still checking for saved session — don't redirect yet

    const inAuthGroup = segments[0] === "(auth)";

    if (!session && !inAuthGroup) {
      // Not logged in + not on login screen → send to login
      router.replace("/(auth)/login");
    } else if (session && inAuthGroup && !isLeavingSignIn) {
      // Logged in + still on login screen → send to main app
      router.replace("/(tabs)");
    }
  }, [session, isLoading, isLeavingSignIn, segments, router]);

  // ThemeProvider gives all child screens access to light/dark theme colors.
  // Stack defines the available screen groups for navigation.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={navigationTheme(scheme)}>
            <SignInOpeningStage>
              <Stack screenOptions={stackHeaderOptions(scheme)}>
                <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                <Stack.Screen
                  name="(tabs)"
                  options={{
                    headerShown: false,
                    animation: reducedMotion ? "fade" : "none",
                  }}
                />
                <Stack.Screen
                  name="item/[id]"
                  options={{ title: "Batch" }}
                />
                <Stack.Screen
                  name="food/[id]"
                  options={{ title: "" }}
                />
                <Stack.Screen
                  name="review-expired"
                  options={{ title: "Review expired" }}
                />
                <Stack.Screen
                  name="set-name"
                  options={{ headerShown: false, presentation: "modal" }}
                />
                <Stack.Screen
                  name="cook"
                  options={{ headerShown: false, presentation: "fullScreenModal" }}
                />
                <Stack.Screen
                  name="scan-review"
                  options={{ title: "Review item", headerBackTitle: "Scan" }}
                />
              </Stack>
            </SignInOpeningStage>
          </ThemeProvider>
          <SafeAreaToast />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
