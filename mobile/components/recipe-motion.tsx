import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { radius } from "@/constants/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const REDUCED_PRESSED_OPACITY = 0.6;
type RecipePressableProps = Omit<
  ComponentProps<typeof AnimatedPressable>,
  "style"
> & {
  style?: StyleProp<ViewStyle>;
  /**
   * Leaves out the dimming, for a surface that covers something else: dimmed,
   * it would let what is behind it show through.
   */
  opaque?: boolean;
};

/**
 * A Pressable that shrinks to 97 percent in 90 ms while held and springs
 * back, and draws an accent outline while it has keyboard focus. With Reduce
 * Motion on, it dims to 60 percent of its own opacity while held instead of
 * shrinking.
 */
export function RecipePressable({
  onPressIn,
  onPressOut,
  onFocus,
  onBlur,
  style,
  opaque = false,
  ...props
}: RecipePressableProps) {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const dim = useRef(new Animated.Value(1)).current;
  const [focused, setFocused] = useState(false);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (reducedMotion) scale.setValue(1);
    return () => scale.stopAnimation();
  }, [reducedMotion, scale]);
  const callerOpacity = StyleSheet.flatten(style)?.opacity ?? 1;
  const dimmed = useMemo(
    () => ({ opacity: Animated.multiply(dim, callerOpacity) }),
    [dim, callerOpacity],
  );
  return (
    <AnimatedPressable
      {...props}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      onPressIn={(event) => {
        if (reducedMotion) dim.setValue(opaque ? 1 : REDUCED_PRESSED_OPACITY);
        else
          Animated.timing(scale, {
            toValue: 0.97,
            duration: 90,
            useNativeDriver: true,
          }).start();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        dim.setValue(1);
        if (reducedMotion) scale.setValue(1);
        else
          Animated.spring(scale, {
            toValue: 1,
            stiffness: 350,
            damping: 24,
            mass: 0.6,
            useNativeDriver: true,
          }).start();
        onPressOut?.(event);
      }}
      style={[
        style,
        focused && {
          outlineColor: colors.accent,
          outlineWidth: 2,
          outlineOffset: 3,
        },
        reducedMotion && dimmed,
        { transform: [{ scale }] },
      ]}
    />
  );
}

/**
 * Shows three accent dots that pulse in turn, hidden from screen readers.
 * With Reduce Motion on, the dots hold at a fixed opacity.
 */
export function RecipeActivity({ reducedMotion }: { reducedMotion: boolean }) {
  const { colors } = useTheme();
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) {
      phase.setValue(0);
      return;
    }
    const animation = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: 1500,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [phase, reducedMotion]);
  return (
    <View
      style={styles.dots}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {[0, 1, 2].map((index) => (
        <Animated.View
          key={index}
          style={[
            styles.dot,
            {
              backgroundColor: colors.accent,
              opacity: reducedMotion
                ? 0.6
                : phase.interpolate({
                    inputRange: [0, 0.15 + index * 0.15, 0.3 + index * 0.15, 1],
                    outputRange: [0.3, 1, 0.3, 0.3],
                  }),
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", alignItems: "center", gap: 5, height: 20 },
  dot: { width: 5, height: 5, borderRadius: radius.pill },
});
