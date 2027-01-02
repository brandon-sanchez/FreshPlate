import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import * as AppleAuthentication from "expo-apple-authentication";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Artwork, type Drawing } from "@/components/fridge-chef/drawing";
import { KITCHEN_COLORS } from "@/components/fridge-chef/kitchen-scene";
import WelcomeScene, {
  fitWelcomeScene,
} from "@/components/fridge-chef/welcome-scene";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { easeOut, progress } from "@/lib/chef-motion";
import type { Box } from "@/lib/opening-motion";

const WORDS_BELOW_COUNTER = 66;
const WIDEST = 420;
const BUTTON_HEIGHT = 54;
const GOOGLE_LOGO_SIZE = 20;
const INK = "#1F1F1F";
const FADES_OUT_IN_S = 0.2;
const ENTRANCE = { starts: 0.3, gap: 0.06, lasts: 0.42, travel: 14 } as const;

const GOOGLE_LOGO: Drawing = {
  box: [0, 0, 48, 48],
  svg: `<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>`,
};

/** An account someone can sign in with. */
export type SignInProvider = "apple" | "google";

/** Props for {@link SignInPage}. */
export type SignInPageProps = {
  /** Seconds since the page opened. */
  seconds: SharedValue<number>;
  /** How far into an apology the chef is, from 0 to 1. */
  sorry: SharedValue<number>;
  /** The button that shows a spinner. Both ignore taps while it is set. */
  busy: SignInProvider | null;
  onSignIn?: (provider: SignInProvider) => void;
  /** Set while the page opens onto Home through its `busy` button. */
  leaving?: {
    /** Seconds since the page started to leave. */
    clock: SharedValue<number>;
    /** Called with where the `busy` button is, once the page is laid out. */
    onPlaced: (button: Box) => void;
  };
};

/**
 * Lays out the sign-in page: the fridge chef's kitchen above the app's name
 * and the sign-in buttons. The kitchen moves and shrinks to fit the words, so
 * large text never covers the chef. Apple sign-in shows on iOS only.
 */
export default function SignInPage({
  seconds,
  sorry,
  busy,
  onSignIn,
  leaving,
}: SignInPageProps) {
  const { fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [wordsTop, setWordsTop] = useState(0);
  const isReady = size.width > 0 && wordsTop > 0;
  const pageRef = useRef<ViewInstance>(null);
  const tappedRef = useRef<ViewInstance>(null);
  const onPlaced = leaving?.onPlaced;

  useEffect(() => {
    if (!isReady || !onPlaced) return;
    if (!pageRef.current) return;
    tappedRef.current?.measureLayout(pageRef.current, (x, y, width) =>
      onPlaced({ x, y, width, height: BUTTON_HEIGHT }),
    );
  }, [isReady, onPlaced]);

  const buttonProps = (provider: SignInProvider) => ({
    seconds,
    leavesOn: leaving?.clock,
    leavesIn: provider === busy ? 0 : FADES_OUT_IN_S,
    placeRef: provider === busy ? tappedRef : undefined,
  });

  return (
    <View
      ref={pageRef}
      style={styles.page}
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      {isReady && (
        <WelcomeScene
          seconds={seconds}
          sorry={sorry}
          frame={fitWelcomeScene(
            size.width,
            size.height,
            wordsTop - WORDS_BELOW_COUNTER,
            insets.top,
          )}
        />
      )}
      <View
        style={[
          styles.words,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) },
        ]}
        onLayout={({ nativeEvent }: LayoutChangeEvent) =>
          setWordsTop(nativeEvent.layout.y)
        }
      >
        <Arriving seconds={seconds} order={0}>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
            style={[styles.name, { fontFamily: fonts.display }]}
          >
            FreshPlate
          </Text>
          <Text
            maxFontSizeMultiplier={1.6}
            style={[styles.line, { fontFamily: fonts.body }]}
          >
            Hungry? Let’s see what’s in the fridge.
          </Text>
        </Arriving>
        {Platform.OS === "ios" && (
          <Arriving {...buttonProps("apple")} order={1}>
            <View pointerEvents={busy ? "none" : "auto"} style={styles.button}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={
                  AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                }
                buttonStyle={
                  AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                }
                cornerRadius={radius.lg}
                style={styles.appleButton}
                onPress={() => onSignIn?.("apple")}
              />
              {busy === "apple" && (
                <View style={styles.appleBusy}>
                  <ActivityIndicator
                    color={INK}
                    accessibilityLabel="Signing in with Apple"
                  />
                </View>
              )}
            </View>
          </Arriving>
        )}
        <Arriving {...buttonProps("google")} order={2}>
          <Pressable
            style={({ pressed }) => [
              styles.button,
              styles.googleButton,
              pressed && styles.pressed,
            ]}
            onPress={() => onSignIn?.("google")}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            accessibilityState={{
              disabled: busy !== null,
              busy: busy === "google",
            }}
          >
            {busy === "google" ? (
              <ActivityIndicator color={INK} />
            ) : (
              <>
                <Artwork
                  drawing={GOOGLE_LOGO}
                  scale={GOOGLE_LOGO_SIZE / GOOGLE_LOGO.box[2]}
                />
                <Text
                  maxFontSizeMultiplier={1.4}
                  style={[
                    styles.googleText,
                    { fontFamily: fonts.bodyStrong },
                  ]}
                >
                  Continue with Google
                </Text>
              </>
            )}
          </Pressable>
        </Arriving>
        <Arriving
          seconds={seconds}
          order={3}
          leavesOn={leaving?.clock}
        >
          <Text
            maxFontSizeMultiplier={1.6}
            style={[styles.privacy, { fontFamily: fonts.body }]}
          >
            We only use your name and email to create your account.
          </Text>
        </Arriving>
      </View>
    </View>
  );
}

function Arriving({
  seconds,
  order,
  leavesOn,
  leavesIn = FADES_OUT_IN_S,
  placeRef,
  children,
}: {
  seconds: SharedValue<number>;
  order: number;
  /** Seconds since the page started to leave. */
  leavesOn?: SharedValue<number>;
  /** How long it fades out for, in seconds. 0 hides it at once. */
  leavesIn?: number;
  placeRef?: RefObject<ViewInstance | null>;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const starts = ENTRANCE.starts + order * ENTRANCE.gap;
    const arrived = easeOut(
      progress(seconds.get(), starts, starts + ENTRANCE.lasts),
    );
    const sinceLeaving = leavesOn ? leavesOn.get() : 0;
    return {
      opacity: sinceLeaving > 0 ? 1 - Math.min(1, sinceLeaving / leavesIn) : arrived,
      transform: [{ translateY: (1 - arrived) * ENTRANCE.travel }],
    };
  });
  return (
    <Animated.View style={style} needsOffscreenAlphaCompositing>
      <View ref={placeRef} collapsable={false}>
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: KITCHEN_COLORS.counter },
  words: {
    position: "absolute",
    bottom: 0,
    alignSelf: "center",
    width: "100%",
    maxWidth: WIDEST,
    paddingHorizontal: spacing.xxl,
  },
  name: {
    color: "#FFFFFF",
    fontSize: fontSize.wordmark,
    lineHeight: lineHeight.wordmark,
    letterSpacing: -0.045 * fontSize.wordmark,
    textAlign: "center",
  },
  line: {
    color: "#FFFFFF",
    fontSize: fontSize.heading,
    lineHeight: lineHeight.heading,
    marginTop: 6,
    marginBottom: spacing.xxl,
    textAlign: "center",
  },
  button: { height: BUTTON_HEIGHT, marginBottom: spacing.md },
  appleButton: { height: BUTTON_HEIGHT },
  appleBusy: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    backgroundColor: "#FFFFFF",
  },
  googleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: radius.lg,
    backgroundColor: "#FFFFFF",
  },
  pressed: { transform: [{ scale: 0.97 }] },
  googleText: { color: INK, fontSize: fontSize.heading },
  privacy: {
    color: "#A3A9A2",
    fontSize: fontSize.label,
    lineHeight: lineHeight.label,
    marginTop: 6,
    marginHorizontal: -spacing.sm,
    textAlign: "center",
  },
});
