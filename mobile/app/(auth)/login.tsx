import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import {
  Easing,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useQueryClient } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import SignInPage, {
  type SignInProvider,
} from "@/components/sign-in/sign-in-page";
import { profileQuery } from "@/hooks/useProfile";
import { useSceneClock } from "@/hooks/useSceneClock";
import { APOLOGY_S, WELCOME_STILL_S } from "@/lib/welcome-motion";
import { useAuthStore } from "@/stores/auth";
import { useSignInOpeningStore } from "@/stores/signInOpening";

const LONGEST_NAME_WAIT_MS = 1500;
const SORRY_CHEF_SHOWS_FOR_MS = 520;

function wayToFix(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("network") || message.includes("fetch")
    ? "Check your internet and try again."
    : "Wait a moment and try again.";
}

/**
 * Shows the sign-in page, with Google sign-in everywhere and Apple sign-in on
 * iOS. When signing in fails, the chef looks sorry and then an alert says what
 * to do. Backing out of Apple's or Google's own screen shows nothing.
 */
export default function LoginScreen() {
  const reducedMotion = useReducedMotion();
  const seconds = useSceneClock(reducedMotion ? WELCOME_STILL_S : null);
  const sorry = useSharedValue(0);
  const [busy, setBusy] = useState<SignInProvider | null>(null);
  const alertTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queryClient = useQueryClient();
  const signInWithApple = useAuthStore((s) => s.signInWithApple);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);

  useEffect(() => () => clearTimeout(alertTimer.current), []);

  const apologize = (fix: string) => {
    const turnSorry = (to: 0 | 1, lasts: number) =>
      sorry.set(
        withTiming(to, { duration: lasts * 1000, easing: Easing.linear }),
      );
    const recover = () => turnSorry(0, APOLOGY_S.ends);
    turnSorry(1, APOLOGY_S.starts);
    alertTimer.current = setTimeout(
      () => {
        setBusy(null);
        Alert.alert("Couldn’t sign you in", fix, [
          { text: "OK", onPress: recover },
        ]);
      },
      reducedMotion ? 0 : SORRY_CHEF_SHOWS_FOR_MS,
    );
  };

  const openHome = async (provider: SignInProvider) => {
    const userId = useAuthStore.getState().user?.id;
    if (userId) {
      await Promise.race([
        queryClient.prefetchQuery(profileQuery(userId)),
        new Promise((resolve) => setTimeout(resolve, LONGEST_NAME_WAIT_MS)),
      ]);
    }
    useSignInOpeningStore.setState({
      isSigningIn: false,
      opening: reducedMotion ? null : { provider, pageSeconds: seconds.get() },
    });
  };

  const signIn = async (provider: SignInProvider) => {
    const stop = () => useSignInOpeningStore.setState({ isSigningIn: false });
    setBusy(provider);
    useSignInOpeningStore.setState({ isSigningIn: true });
    try {
      if (await (provider === "apple" ? signInWithApple() : signInWithGoogle())) {
        await openHome(provider);
        return;
      }
      stop();
      setBusy(null);
    } catch (error) {
      stop();
      apologize(wayToFix(error));
    }
  };

  return (
    <>
      <StatusBar style="dark" />
      <SignInPage
        seconds={seconds}
        sorry={sorry}
        busy={busy}
        onSignIn={(provider) => void signIn(provider)}
      />
    </>
  );
}
