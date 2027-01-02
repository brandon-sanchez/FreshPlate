import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Path, Svg } from "react-native-svg";
import { LOGO_DARK } from "@/components/fridge-chef/dome-art";
import SignInPage from "@/components/sign-in/sign-in-page";
import { radius } from "@/constants/theme";
import { useSceneClock } from "@/hooks/useSceneClock";
import { easeInOut, easeOut, progress } from "@/lib/chef-motion";
import {
  OPENING_S,
  fullRadius,
  growingRadius,
  shrunkButton,
  type Box,
} from "@/lib/opening-motion";
import {
  useSignInOpeningStore,
  type SignInOpening,
} from "@/stores/signInOpening";

const RISE = 22;
const CHECK_LENGTH = 24;

const OpeningClock = createContext<SharedValue<number> | null>(null);

/**
 * Returns a style that raises content into place while the sign-in page opens
 * onto Home. At any other time the content is simply in place.
 *
 * @param part - The part of {@link OPENING_S} that times it.
 */
export function useOpeningRise(part: "nameRises" | "greetingRises") {
  const clock = useContext(OpeningClock);
  const [starts, ends] = OPENING_S[part];
  return useAnimatedStyle(() => {
    const risen = clock ? easeOut(progress(clock.get(), starts, ends)) : 1;
    return {
      opacity: risen,
      transform: [{ translateY: (1 - risen) * RISE }],
    };
  });
}

/**
 * Wraps the app's screens. Once someone signs in, it goes to Home and shows
 * it through the sign-in button, which grows until Home fills the screen.
 */
export default function SignInOpeningStage({
  children,
}: {
  /** The app's navigator. */
  children: ReactNode;
}) {
  const opening = useSignInOpeningStore((store) => store.opening);
  const screen = useWindowDimensions();
  const clock = useSharedValue<number>(OPENING_S.done);
  const [button, setButton] = useState<Box | null>(null);
  const isOnHome = (useSegments() as string[])[0] === "(tabs)";
  const isOpening = opening !== null && button !== null;
  const [isClockCovered, setIsClockCovered] = useState(false);
  const full = button ? fullRadius(button, screen) : 0;
  const center = button && {
    x: button.x + button.width / 2,
    y: button.y + button.height / 2,
  };

  useEffect(() => {
    if (!isOpening) return;
    clock.set(0);
    clock.set(playTo(OPENING_S.holds, 0));
    router.replace("/(tabs)");
  }, [clock, isOpening]);

  useEffect(() => {
    if (!isOpening || !isOnHome) return;
    const from = clock.get();
    clock.set(playTo(OPENING_S.done, from));
    const timers = [
      setTimeout(
        () => setIsClockCovered(true),
        (OPENING_S.coversClock - from) * 1000,
      ),
      setTimeout(
        () => {
          useSignInOpeningStore.setState({ opening: null });
          setButton(null);
          setIsClockCovered(false);
        },
        (OPENING_S.done - from) * 1000,
      ),
    ];
    return () => timers.forEach(clearTimeout);
  }, [clock, isOnHome, isOpening]);

  const windowStyle = useAnimatedStyle(() => {
    if (!button) return { opacity: 1, transform: [{ scale: 1 }] };
    const t = clock.get();
    return {
      opacity: t >= OPENING_S.grows[0] ? 1 : 0,
      transform: [{ scale: growingRadius(t, button, full) / full }],
    };
  });
  const screensStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: button ? full / growingRadius(clock.get(), button, full) : 1 },
    ],
  }));

  return (
    <OpeningClock.Provider value={clock}>
      <View style={styles.stage}>
        {opening && (
          <LeavingPage opening={opening} clock={clock} onPlaced={setButton} />
        )}
        <Animated.View
          pointerEvents={isOpening ? "none" : "auto"}
          style={[
            isOpening && center
              ? {
                  position: "absolute",
                  left: center.x - full,
                  top: center.y - full,
                  width: full * 2,
                  height: full * 2,
                  borderRadius: full,
                  overflow: "hidden",
                }
              : styles.stage,
            windowStyle,
          ]}
        >
          <Animated.View
            style={[
              isOpening && center
                ? {
                    position: "absolute",
                    left: full - center.x,
                    top: full - center.y,
                    width: screen.width,
                    height: screen.height,
                    transformOrigin: [center.x, center.y, 0],
                  }
                : styles.stage,
              screensStyle,
            ]}
          >
            {children}
          </Animated.View>
        </Animated.View>
        {opening && button && (
          <OpeningButton clock={clock} button={button} full={full} />
        )}
        {opening && !isClockCovered && <StatusBar style="dark" />}
      </View>
    </OpeningClock.Provider>
  );
}

function playTo(seconds: number, from: number) {
  return withTiming(seconds, {
    duration: (seconds - from) * 1000,
    easing: Easing.linear,
  });
}

function LeavingPage({
  opening: { provider, pageSeconds },
  clock,
  onPlaced,
}: {
  opening: SignInOpening;
  clock: SharedValue<number>;
  /** Called with where the tapped button is, once the page is laid out. */
  onPlaced: (button: Box) => void;
}) {
  const seconds = useSceneClock(null, pageSeconds);
  const sorry = useSharedValue(0);
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SignInPage
        seconds={seconds}
        sorry={sorry}
        busy={provider}
        leaving={{ clock, onPlaced }}
      />
    </View>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

function OpeningButton({
  clock,
  button,
  full,
}: {
  clock: SharedValue<number>;
  button: Box;
  full: number;
}) {
  const x = button.x + button.width / 2;
  const y = button.y + button.height / 2;
  const pill = useAnimatedStyle(() => {
    const t = clock.get();
    const { width, corner } = shrunkButton(t, button, radius.lg);
    return {
      left: x - width / 2,
      width,
      borderRadius: corner,
      opacity: t < OPENING_S.grows[0] ? 1 : 0,
    };
  });
  const circle = useAnimatedStyle(() => {
    const t = clock.get();
    return {
      opacity:
        t < OPENING_S.grows[0]
          ? 0
          : 1 - easeInOut(progress(t, ...OPENING_S.clears)),
      transform: [{ scale: growingRadius(t, button, full) / full }],
    };
  });
  const check = useAnimatedProps(() => ({
    strokeDashoffset:
      CHECK_LENGTH * (1 - shrunkButton(clock.get(), button, radius.lg).check),
  }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.circle,
          {
            left: x - full,
            top: y - full,
            width: full * 2,
            height: full * 2,
            borderRadius: full,
          },
          circle,
        ]}
      />
      <Animated.View
        style={[styles.pill, { top: button.y, height: button.height }, pill]}
      >
        <Svg width={54} height={54} viewBox="0 0 54 54">
          <AnimatedPath
            animatedProps={check}
            d="M19 28l6 6 11-13"
            fill="none"
            stroke={LOGO_DARK}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={CHECK_LENGTH}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1 },
  circle: { position: "absolute", backgroundColor: "#FFFFFF" },
  pill: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
});
