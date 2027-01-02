import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import KitchenScene, {
  counterFrontTop,
  fitScene,
} from "@/components/fridge-chef/kitchen-scene";
import { fontSize, lineHeight } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { useWaitClock } from "@/hooks/useWaitClock";
import { planWait, type WaitInput } from "@/lib/wait-plan";

type RecipeWaitProps = Pick<WaitInput, "preferences" | "foods" | "again"> & {
  /** The height the tab bar covers at the bottom, in points. */
  bottomInset: number;
  /** Content kept at the top of the kitchen, below the safe area. */
  banner?: ReactNode;
};

/**
 * Fills the Recipes tab while recipes generate: the fridge chef cooks the
 * household's food, and the words below say what the app is looking for. The
 * wait is planned once, when this mounts.
 */
export default function RecipeWait({
  preferences,
  foods,
  again,
  bottomInset,
  banner,
}: RecipeWaitProps) {
  const { fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const [startedAt] = useState(Date.now);
  const [steps] = useState(() => planWait({ preferences, foods, again }));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { seconds, tosses } = useWaitClock({
    startedAt,
    running: focused,
    reducedMotion,
  });
  const { title, text, pan } = steps[Math.min(tosses, steps.length - 1)];
  const frame = useMemo(() => fitScene(size.width, size.height), [size]);

  useEffect(() => {
    if (focused) AccessibilityInfo.announceForAccessibility(title);
  }, [focused, title]);

  return (
    <View
      testID="recipe-wait"
      style={styles.screen}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      {focused && <StatusBar style="dark" />}
      {size.width > 0 && (
        <KitchenScene seconds={seconds} pan={pan} frame={frame} />
      )}
      {banner && (
        <View style={[styles.banner, { top: insets.top + 16 }]}>{banner}</View>
      )}
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${title}. ${text}`}
        style={[
          styles.words,
          { top: counterFrontTop(frame), bottom: bottomInset },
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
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
