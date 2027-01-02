import { useEffect, useRef, useState } from "react";
import { Animated, Keyboard, StyleSheet, Text, View } from "react-native";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import GlassSurface from "@/components/glass-surface";
import { RecipePressable } from "@/components/recipe-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { TAB_SPRING } from "@/lib/motion";
import { GLASS_BAR_HEIGHT, glassBarBottom } from "@/lib/tab-bar";
import { fontSize } from "@/constants/theme";

const ICONS = {
  index: "home",
  inventory: "archive",
  recipes: "book-open",
  profile: "user",
} as const;

function iconForRoute(name: string) {
  switch (name) {
    case "index":
    case "inventory":
    case "recipes":
    case "profile":
      return ICONS[name];
    default:
      return "circle";
  }
}

/**
 * Renders the app's floating tab bar, used where there is no native glass one:
 * a capsule with a sliding pill under the selected tab. It hides while the
 * keyboard is open.
 */
export default function GlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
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
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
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
        bottom: glassBarBottom(insets.bottom),
        height: GLASS_BAR_HEIGHT,
      }}
    >
      <GlassSurface radius={38} style={StyleSheet.absoluteFill} />
      {width > 0 && (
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
          const options = descriptors[route.key].options;
          const label = options.title ?? route.name;
          return (
            <RecipePressable
              key={route.key}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              testID={"tab-" + route.name}
              onPress={() => {
                const event = emitter.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!selected && !event.defaultPrevented)
                  navigateToTab(route.key);
              }}
              onLongPress={() =>
                emitter.emit({ type: "tabLongPress", target: route.key })
              }
              style={{
                flex: 1,
                minHeight: 60,
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
              }}
            >
              <Feather
                name={iconForRoute(route.name)}
                size={21}
                color={selected ? colors.accent : colors.textMuted}
              />
              <Text
                style={{
                  fontFamily: selected ? fonts.bodyStrong : fonts.body,
                  fontSize: fontSize.caption,
                  color: selected ? colors.accent : colors.textMuted,
                }}
              >
                {label}
              </Text>
            </RecipePressable>
          );
        })}
      </View>
    </View>
  );
}
