import {
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from "react-native-reanimated";
import { useIsFocused } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import FailedTry from "@/components/fridge-chef/failed-try";
import KitchenScene, {
  counterFrontTop,
  fitScene,
} from "@/components/fridge-chef/kitchen-scene";
import { DEFAULT_PHOTO, measurePhotoFrame } from "@/components/fridge-chef/photo-frame";
import Serving from "@/components/fridge-chef/serving";
import { fontSize, lineHeight } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { useWaitClock } from "@/hooks/useWaitClock";
import { easeInOut, progress, tossesBy } from "@/lib/chef-motion";
import { ENDING_OVER_S } from "@/lib/fail-motion";
import {
  PLATE,
  SERVE_S,
  nextServeAt,
} from "@/lib/serve-motion";
import { dishOf, planWait, type WaitInput } from "@/lib/wait-plan";
import { useRecipeWaitStore } from "@/stores/recipeWait";
import type { RecipeSuggestion } from "@/types/recipes";

type RecipeWaitProps = Pick<WaitInput, "preferences" | "foods" | "again"> & {
  /** The height the tab bar covers at the bottom, in points. */
  bottomInset: number;
  /** Content kept at the top of the kitchen, below the safe area. */
  banner?: ReactNode;
  /** The first recipe once recipes have arrived, which starts the finish. */
  served?: RecipeSuggestion;
  /** The first recipe card's photo, which the plate grows into. */
  photoRef?: RefObject<ViewInstance | null>;
  /** Called once the recipes can take over the screen. */
  onServed: () => void;
  /** True once making the recipes has failed, which shows the empty pan. */
  failed?: boolean;
  onRetry: () => void;
  /** Called when the cook wants to change what they asked for. */
  onEditAnswers: () => void;
};

const CARD_SETTLED_S = SERVE_S.grows - 0.1;
const RETRY_STARTS_AT_S = 0.42;

/**
 * Covers the Recipes tab while recipes generate: the fridge chef cooks the
 * household's food, and the words below say what the app is looking for. When
 * recipes arrive, the chef flips the food onto a plate that becomes the first
 * card. When making them fails, the thrown food never comes back down and the
 * cook can try again. The wait is planned once, when this mounts.
 *
 * It shares the wait through `useRecipeWaitStore`, which the small chef on the
 * other tabs shows. With Reduce Motion on, or with the tab out of sight, the
 * recipes take over at once, and a failed try shows only its last moment.
 */
export default function RecipeWait({
  preferences,
  foods,
  again,
  bottomInset,
  banner,
  served,
  photoRef,
  onServed,
  failed = false,
  onRetry,
  onEditAnswers,
}: RecipeWaitProps) {
  const { fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const [failedFromStart] = useState(failed);
  const [startedAt] = useState(() => {
    const ahead = failed ? ENDING_OVER_S : again ? RETRY_STARTS_AT_S : 0;
    return Date.now() - ahead * 1000;
  });
  const [steps] = useState(() => planWait({ preferences, foods, again }));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [revealed, setRevealed] = useState(false);
  const { seconds, tosses } = useWaitClock({
    startedAt,
    running: focused,
    reducedMotion,
  });
  const ending = useRecipeWaitStore(({ wait }) =>
    wait?.startedAt === startedAt ? wait.ending : null,
  );
  const shownToss = ending ? tossesBy(ending.at) : tosses;
  const { title, text, pan } = steps[Math.min(shownToss, steps.length - 1)];
  const frame = useMemo(() => fitScene(size.width, size.height), [size]);
  const endsAt = useSharedValue(Infinity);
  const finish = useDerivedValue(() => seconds.get() - endsAt.get());
  const photo = useSharedValue(DEFAULT_PHOTO);

  useEffect(() => {
    if (focused) AccessibilityInfo.announceForAccessibility(title);
  }, [focused, title]);

  const measurePhoto = useEffectEvent(() =>
    measurePhotoFrame(photoRef, frame, (place) => photo.set(place)),
  );
  const { begin, end, clear, abandon, setKitchenShown } =
    useRecipeWaitStore.getState();
  useEffect(() => {
    begin({ startedAt, steps });
    return () => abandon(startedAt);
  }, [abandon, begin, startedAt, steps]);

  const endWait = useEffectEvent(() => {
    const at = nextServeAt((Date.now() - startedAt) / 1000);
    if (served) end(startedAt, { kind: "served", at, recipe: served, photoRef });
    else {
      end(startedAt, {
        kind: "failed",
        at,
        retry: onRetry,
        alreadyShown: failedFromStart,
      });
    }
  });
  const recipeId = served?.recipe_id;
  useEffect(() => {
    if (recipeId !== undefined || failed) endWait();
  }, [recipeId, failed]);

  const handOver = useEffectEvent(() => {
    const smallChefHandsOver = !focused;
    if (!smallChefHandsOver) clear(startedAt);
    onServed();
  });
  const plays = focused && !reducedMotion;
  useEffect(() => {
    if (!ending) return;
    const isOver =
      reducedMotion || (ending.kind === "failed" && ending.alreadyShown);
    endsAt.set(isOver ? -ENDING_OVER_S : ending.at);
    if (ending.kind === "failed") return;
    if (!plays) {
      handOver();
      return;
    }
    const now = (Date.now() - startedAt) / 1000;
    const after = (finishSeconds: number, run: () => void) =>
      setTimeout(run, (ending.at - now + finishSeconds) * 1000);
    const timers = [
      after(CARD_SETTLED_S, measurePhoto),
      after(SERVE_S.grows, () => setRevealed(true)),
      after(SERVE_S.done, handOver),
    ];
    return () => timers.forEach(clearTimeout);
  }, [ending, endsAt, plays, reducedMotion, startedAt]);
  useEffect(() => {
    if (ending?.kind === "served") {
      AccessibilityInfo.announceForAccessibility("Your recipes are ready");
    }
  }, [ending]);

  useEffect(() => {
    setKitchenShown(focused && !revealed);
    return () => setKitchenShown(false);
  }, [focused, revealed, setKitchenShown]);

  const leaving = useAnimatedStyle(() => {
    if (failed) return { opacity: 1, transform: [{ scale: 1 }] };
    const gone = easeInOut(
      progress(finish.get(), SERVE_S.grows + 0.05, SERVE_S.grows + 0.6),
    );
    return {
      opacity: 1 - progress(gone, 0.55, 1),
      transform: [{ scale: 1 + gone * 0.35 }],
    };
  });
  const wordsStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress(finish.get(), 0, 0.3),
  }));

  return (
    <View
      testID="recipe-wait"
      pointerEvents={revealed ? "none" : "auto"}
      style={styles.screen}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      {focused && <StatusBar style="dark" />}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            transformOrigin: [
              frame.left + PLATE.x * frame.scale,
              frame.top + PLATE.y * frame.scale,
              0,
            ],
          },
          leaving,
        ]}
      >
        {size.width > 0 && (
          <KitchenScene
            seconds={seconds}
            ending={failed ? "failed" : "served"}
            endsAt={endsAt}
            pan={pan}
            frame={frame}
          />
        )}
        {banner && (
          <View style={[styles.banner, { top: insets.top + 16 }]}>
            {banner}
          </View>
        )}
        {failed && (
          <FailedTry
            finish={finish}
            style={{ top: counterFrontTop(frame), bottom: bottomInset }}
            onRetry={onRetry}
            onEditAnswers={onEditAnswers}
          />
        )}
        {!failed && (
          <Animated.View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${title}. ${text}`}
            style={[
              styles.words,
              { top: counterFrontTop(frame), bottom: bottomInset },
              wordsStyle,
            ]}
          >
            <Text
              maxFontSizeMultiplier={1.6}
              style={[styles.title, { fontFamily: fonts.display }]}
            >
              {title}
            </Text>
            <Text
              maxFontSizeMultiplier={1.6}
              style={[styles.text, { fontFamily: fonts.body }]}
            >
              {text}
            </Text>
          </Animated.View>
        )}
      </Animated.View>
      {served && ending && (
        <Serving
          finish={finish}
          frame={frame}
          pan={pan}
          dish={dishOf(served) ?? pan}
          recipe={served}
          photo={photo}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  banner: { position: "absolute", left: 24, right: 24 },
  words: {
    position: "absolute",
    left: 24,
    right: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: "#FFFFFF",
    fontSize: fontSize.largeTitle,
    lineHeight: lineHeight.largeTitle,
    letterSpacing: -0.6,
    textAlign: "center",
  },
  text: {
    color: "#FFFFFF",
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    marginTop: 6,
    textAlign: "center",
  },
});
