import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { fontSize, lineHeight, radius } from "@/constants/theme";

const GENERATION_STEPS = [
  "Starting with what's in your kitchen",
  "Finding a few ideas for you",
  "Giving your recipes a final look",
  "Plating each dish for its photo",
];
const GENERATION_STEP_INTERVAL_MS = 6500;

/**
 * Shows recipe generation progress: a spinning ring, shimmering letters, and
 * a step label that advances every 6.5 seconds and stops on the last step.
 * With Reduce Motion on, the ring and letters hold still.
 *
 * Adapted from the 21st.dev AI Loader by `@beratberkayg`.
 */
export default function RecipeGenerationLoader() {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const [stepIndex, setStepIndex] = useState(0);
  const rotation = useRef(new Animated.Value(0)).current;
  const letters = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const interval = setInterval(() => {
      setStepIndex((current) => {
        if (current >= GENERATION_STEPS.length - 1) {
          clearInterval(interval);
          return current;
        }
        return current + 1;
      });
    }, GENERATION_STEP_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      rotation.setValue(0);
      letters.setValue(0);
      return;
    }
    const spin = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 5000,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    const shimmer = Animated.loop(
      Animated.timing(letters, {
        toValue: 1,
        duration: 3000,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    spin.start();
    shimmer.start();
    return () => {
      spin.stop();
      shimmer.stop();
    };
  }, [letters, reducedMotion, rotation]);

  return (
    <View
      testID="recipe-generation-loader"
      style={[styles.container, { backgroundColor: colors.bg }]}
    >
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Generating recipes"
        style={styles.loader}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.ringBase, { borderColor: colors.accentSoft }]}
        />
        <Animated.View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.ringLayer,
            {
              transform: [
                {
                  rotate: rotation.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["90deg", "450deg"],
                  }),
                },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.ringGlow,
              {
                borderBottomColor: colors.accent,
                borderLeftColor: colors.accentSoft,
                shadowColor: colors.accent,
              },
            ]}
          />
          <View
            style={[
              styles.ringEdge,
              {
                borderBottomColor: colors.accent,
                borderRightColor: colors.accentSoft,
                shadowColor: colors.accent,
              },
            ]}
          />
          <View
            style={[styles.ringInner, { borderBottomColor: colors.accentSoft }]}
          />
        </Animated.View>
        <View
          style={styles.letters}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {"Generating".split("").map((letter, index) => (
            <Animated.Text
              key={index}
              style={[
                styles.letter,
                {
                  color: colors.accent,
                  fontFamily: fonts.bodyStrong,
                  opacity: reducedMotion
                    ? 1
                    : letters.interpolate({
                        inputRange: [
                          0,
                          0.04 + index * 0.026,
                          0.16 + index * 0.026,
                          0.32 + index * 0.026,
                          1,
                        ],
                        outputRange: [0.4, 0.4, 1, 0.4, 0.4],
                      }),
                  transform: [
                    {
                      scale: reducedMotion
                        ? 1
                        : letters.interpolate({
                            inputRange: [
                              0,
                              0.04 + index * 0.026,
                              0.16 + index * 0.026,
                              0.32 + index * 0.026,
                              1,
                            ],
                            outputRange: [1, 1, 1.15, 1, 1],
                          }),
                    },
                  ],
                },
              ]}
            >
              {letter}
            </Animated.Text>
          ))}
        </View>
      </View>
      <Text
        style={[
          styles.title,
          { color: colors.text, fontFamily: fonts.display },
        ]}
      >
        A little kitchen inspiration
      </Text>
      <Text
        accessibilityLiveRegion="polite"
        style={[
          styles.step,
          { color: colors.textMuted, fontFamily: fonts.body },
        ]}
      >
        {GENERATION_STEPS[stepIndex]}
      </Text>
      <Text
        style={[
          styles.caption,
          { color: colors.textMuted, fontFamily: fonts.body },
        ]}
      >
        Good ideas take a moment.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingBottom: 24,
  },
  loader: {
    width: 180,
    height: 180,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 40,
  },
  ringBase: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  ringLayer: { ...StyleSheet.absoluteFillObject },
  ringGlow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.pill,
    borderWidth: 12,
    borderColor: "transparent",
    opacity: 0.3,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  ringEdge: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: "transparent",
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  ringInner: {
    position: "absolute",
    inset: 8,
    borderRadius: radius.pill,
    borderWidth: 9,
    borderColor: "transparent",
    opacity: 0.6,
  },
  letters: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  letter: { fontSize: fontSize.callout, lineHeight: 22, letterSpacing: 0.4 },
  title: {
    fontSize: fontSize.largeTitle,
    lineHeight: lineHeight.largeTitle,
    letterSpacing: -0.6,
    textAlign: "center",
  },
  step: {
    fontSize: fontSize.callout,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 12,
    minHeight: 42,
  },
  caption: { fontSize: fontSize.caption, lineHeight: 18, textAlign: "center", marginTop: 24 },
});
