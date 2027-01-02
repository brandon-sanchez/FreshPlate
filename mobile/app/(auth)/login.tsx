import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import {
  Easing,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import SignInPage, {
  type SignInProvider,
} from "@/components/sign-in/sign-in-page";
import { useSceneClock } from "@/hooks/useSceneClock";
import { APOLOGY_S, WELCOME_STILL_S } from "@/lib/welcome-motion";
import { useAuthStore } from "@/stores/auth";

const SORRY_CHEF_SHOWS_FOR_MS = 520;

function wasCanceled(error: unknown) {
  return (error as { code?: string } | null)?.code === "ERR_REQUEST_CANCELED";
}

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

  const signIn = async (provider: SignInProvider) => {
    setBusy(provider);
    try {
      await (provider === "apple" ? signInWithApple() : signInWithGoogle());
      setBusy(null);
    } catch (error) {
      if (wasCanceled(error)) setBusy(null);
      else apologize(wayToFix(error));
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
