import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Keyboard, Platform, StyleSheet, Text, View } from "react-native";
import {
  BottomTabBarHeightCallbackContext,
  type BottomTabBarProps,
} from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import GlassSurface from "@/components/glass-surface";
import { RecipePressable } from "@/components/recipe-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { TAB_SPRING } from "@/lib/motion";

const ICONS = {
  index: "home",
  inventory: "archive",
  "add-item": "plus",
  recipes: "book-open",
  profile: "user",
} as const;
const BAR_HEIGHT = 72;

function barBottom(bottomInset: number) {
  return Math.max(bottomInset, 12);
}

/**
 * Returns how far the top edge of {@link GlassTabBar} sits above the bottom of
 * the screen, in points, so floating content such as toasts can clear it.
 *
 * @param bottomInset - The bottom safe-area inset in points.
 */
export function tabBarTop(bottomInset: number) {
  return barBottom(bottomInset) + BAR_HEIGHT;
}

function iconForRoute(name: string) {
  switch (name) {
    case "index":
    case "inventory":
    case "add-item":
    case "recipes":
    case "profile":
      return ICONS[name];
    default:
      return "circle";
  }
}
/**
 * Renders the app's floating tab bar: a glass capsule with a sliding glass
 * pill under the selected tab and a raised glass Add button in the middle. It
 * hides while the keyboard is open.
 *
 * Reports {@link tabBarTop} to the tab navigator as the tab bar height, which
 * is what `useBottomTabBarHeight` returns to each tab screen.
 */
export default function GlassTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(() =>
    Keyboard.isVisible(),
  );
  const position = useRef(new Animated.Value(state.index)).current;
  const slotWidth = width / state.routes.length;
  // The navigator measures only its own tab bar, so this one reports the
  // height `useBottomTabBarHeight` gives the screens. It reports the same
  // height while the keyboard hides it, so a form doesn't jump mid-typing.
  const reportHeight = useContext(BottomTabBarHeightCallbackContext);
  const coveredHeight = tabBarTop(insets.bottom);
  useLayoutEffect(() => {
    reportHeight?.(coveredHeight);
  }, [reportHeight, coveredHeight]);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  useEffect(() => {
    if (reducedMotion) position.setValue(state.index);
    else
      Animated.spring(position, {
        toValue: state.index,
        ...TAB_SPRING,
        useNativeDriver: true,
        isInteraction: false,
      }).start();
    return () => position.stopAnimation();
  }, [position, reducedMotion, state.index]);
  if (keyboardVisible) return null;
  return (
    <View
      testID="glass-tab-bar"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: barBottom(insets.bottom),
        height: BAR_HEIGHT,
      }}
    >
      <GlassSurface radius={38} style={StyleSheet.absoluteFill} />
      {width > 0 && state.routes[state.index]?.name !== "add-item" && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 7,
            bottom: 7,
            left: 4,
            width: slotWidth - 8,
            transform: [{ translateX: Animated.multiply(position, slotWidth) }],
          }}
        >
          <GlassSurface
            radius={30}
            tint={colors.accentSoft}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
      <View style={{ flexDirection: "row", flex: 1 }}>
        {state.routes.map((route, index) => {
          const selected = state.index === index;
          const isAdd = route.name === "add-item";
          const options = descriptors[route.key].options;
          const label = isAdd ? "Add item" : (options.title ?? route.name);
          return (
            <RecipePressable
              key={route.key}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              testID={"tab-" + route.name}
              onPress={() => {
                const event = navigation.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!selected && !event.defaultPrevented)
                  navigation.navigate(route.name, route.params);
              }}
              onLongPress={() =>
                navigation.emit({ type: "tabLongPress", target: route.key })
              }
              style={{
                flex: 1,
                minHeight: 60,
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
              }}
            >
              {isAdd ? (
                <View
                  style={{
                    borderRadius: 27,
                    transform: [{ translateY: -12 }],
                    boxShadow: "0 4px 16px rgba(27,31,28,0.14)",
                  }}
                >
                  <GlassSurface
                    radius={27}
                    tint={colors.accent}
                    interactive
                    style={{
                      width: 54,
                      height: 54,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Feather name="plus" size={25} color={colors.accentInk} />
                  </GlassSurface>
                </View>
              ) : (
                <>
                  <Feather
                    name={iconForRoute(route.name)}
                    size={21}
                    color={selected ? colors.accent : colors.textMuted}
                  />
                  <Text
                    style={{
                      fontFamily: selected ? fonts.bodyStrong : fonts.body,
                      fontSize: 12,
                      color: selected ? colors.accent : colors.textMuted,
                    }}
                  >
                    {label}
                  </Text>
                </>
              )}
            </RecipePressable>
          );
        })}
      </View>
    </View>
  );
}
