import { useEffect, type ComponentProps } from "react";
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInUp,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import GlassSurface from "@/components/glass-surface";
import { RecipePressable } from "@/components/recipe-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { TAB_SPRING } from "@/lib/motion";
import { fontSize, radius } from "@/constants/theme";

const BUTTON_SIZE = 44;
const CHOICE_SIZE = 56;
const STAGGER_MS = 40;

type AddFoodButtonProps = {
  /** Whether the choices are open, which turns the plus into a close mark. */
  open: boolean;
  /** Called when the button is tapped, to open or close the choices. */
  onPress: () => void;
};

/** The round glass add button. Its plus spins into a close mark while {@link AddFoodChoices} is open. */
export function AddFoodButton({ open, onPress }: AddFoodButtonProps) {
  const { colors } = useTheme();
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.value = withSpring(open ? 1 : 0, TAB_SPRING);
  }, [open, turn]);
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.value * 45}deg` }],
  }));

  return (
    <RecipePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={open ? "Close" : "Add food"}
      accessibilityState={{ expanded: open }}
    >
      <GlassSurface
        radius={BUTTON_SIZE / 2}
        tint={colors.accent}
        interactive
        style={{
          width: BUTTON_SIZE,
          height: BUTTON_SIZE,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View style={spin}>
          <Feather name="plus" size={22} color={colors.accentInk} />
        </Animated.View>
      </GlassSurface>
    </RecipePressable>
  );
}

/** One way to add food, drawn as a label beside a round icon. */
export type AddFoodChoice = {
  /** The visible label, which screen readers also announce. */
  label: string;
  /** The icon in the circle. */
  icon: ComponentProps<typeof FontAwesome>["name"];
  /** Called when the choice is tapped. */
  onPress: () => void;
};

type AddFoodChoicesProps = {
  /** The choices, top to bottom. */
  choices: readonly AddFoodChoice[];
  /** Called when the faded page or Android's back button asks to close. */
  onClose: () => void;
};

/**
 * Covers its parent with a faded page and drops in the ways to add food, one
 * after another. With Reduce Motion on, they fade in together. Opening it
 * closes the keyboard.
 */
export function AddFoodChoices({ choices, onClose }: AddFoodChoicesProps) {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    Keyboard.dismiss();
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  return (
    <Animated.View
      entering={FadeIn.duration(160).reduceMotion(ReduceMotion.Never)}
      exiting={FadeOut.duration(140).reduceMotion(ReduceMotion.Never)}
      style={StyleSheet.absoluteFill}
    >
      <Pressable
        testID="add-food-backdrop"
        accessible={false}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, opacity: 0.97 }]}
      />
      <View
        pointerEvents="box-none"
        style={{ alignItems: "flex-end", gap: 12, paddingTop: 12, paddingHorizontal: 16 }}
      >
        {choices.map(({ label, icon, onPress }, index) => (
          <Animated.View
            key={label}
            entering={
              reducedMotion
                ? undefined
                : FadeInUp.springify()
                    .stiffness(320)
                    .damping(26)
                    .mass(0.7)
                    .delay(index * STAGGER_MS)
            }
          >
            <RecipePressable
              onPress={onPress}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
            >
              <Text
                style={{
                  fontFamily: fonts.bodyStrong,
                  fontSize: fontSize.heading,
                  color: colors.text,
                }}
              >
                {label}
              </Text>
              <View
                style={{
                  width: CHOICE_SIZE,
                  height: CHOICE_SIZE,
                  borderRadius: radius.pill,
                  backgroundColor: colors.accentSoft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <FontAwesome name={icon} size={22} color={colors.accent} />
              </View>
            </RecipePressable>
          </Animated.View>
        ))}
      </View>
    </Animated.View>
  );
}
