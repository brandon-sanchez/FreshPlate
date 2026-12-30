import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { RecipePressable } from "@/components/recipe-motion";
import RecipePhoto from "@/components/recipe-photo";
import { motionDuration, recipeSpring } from "@/constants/motion";
import { fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import type { RecipeSuggestion } from "@/types/recipes";

/** One thing the cook did that took recipes out of the stack. */
export type RemovedRecipes = {
  id: string;
  /**
   * A left swipe, a "More like this" or "Less like this", or something from
   * before the app restarted.
   */
  cause: "discarded" | "more" | "less" | "earlier";
  /** The card it started from. A "More like this" leaves this one in place. */
  recipe: RecipeSuggestion;
  /** Every recipe it took out. */
  ids: readonly string[];
};

type RecipeUndoProps = {
  /** Everything taken out of this set of recipes, newest first. */
  removed: readonly RemovedRecipes[];
  /** Puts the recipes of these entries back in the stack. */
  onBringBack: (entries: readonly RemovedRecipes[]) => void;
  /** Space left and right, in points. */
  margin: number;
  /** The tallest the open list may get, in points. */
  maxHeight: number;
  reducedMotion: boolean;
  /** The row it shares, which makes room for the button. */
  children: ReactNode;
};

/** How long a message stays before it shrinks into the button, in milliseconds. */
const NOTICE_MS = 5000;
const ROW = 44;
const BUTTON_WIDTH = 60;
const NOTICE_HEIGHT = 52;
const LIST_HEADER = 52;
const LIST_ROW = 64;
const LIST_PADDING = 8;
/** Under this width, in points, a message leaves out its photo. */
const ROOM_FOR_PHOTO = 300;

/**
 * Lets the cook take back anything that left the stack, for as long as these
 * recipes are on screen.
 *
 * A removal first shows as a message with an Undo button over the row above
 * the cards. After five seconds the message shrinks into a small button with a
 * count. The message's arrow and the button both open a list with an Undo for
 * each removal, so one can come back without the others.
 */
export default function RecipeUndo({
  removed,
  onBringBack,
  margin,
  maxHeight,
  reducedMotion,
  children,
}: RecipeUndoProps) {
  const { colors } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // Removals the message still covers. Once it shrinks, they are in the list.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const known = useRef(new Set(removed.map(({ id }) => id)));

  const newest = removed[0];
  useEffect(() => {
    if (!newest || known.current.has(newest.id)) return;
    known.current.add(newest.id);
    setFresh((ids) => new Set(ids).add(newest.id));
    if (Platform.OS !== "web") {
      AccessibilityInfo.announceForAccessibility(
        `${noticeTitle(newest)}. ${noticeDetail(newest)}. Undo is above the recipes.`,
      );
    }
  }, [newest]);
  useEffect(() => {
    if (fresh.size === 0 || open) return;
    const timer = setTimeout(() => setFresh(new Set()), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [fresh, open]);

  const showing = !newest
    ? "none"
    : open
      ? "list"
      : fresh.has(newest.id)
        ? "notice"
        : "button";
  const width = screenWidth - margin * 2;
  const listHeight = Math.min(
    LIST_HEADER + removed.length * LIST_ROW + LIST_PADDING,
    Math.max(LIST_HEADER + LIST_ROW * 2, maxHeight),
  );
  const target =
    showing === "list"
      ? { width, height: listHeight, top: 0 }
      : showing === "notice"
        ? { width, height: NOTICE_HEIGHT, top: (ROW - NOTICE_HEIGHT) / 2 }
        : { width: BUTTON_WIDTH, height: ROW, top: 0 };
  const box = {
    width: useSharedValue(target.width),
    height: useSharedValue(target.height),
    top: useSharedValue(target.top),
    room: useSharedValue(showing === "none" ? 0 : 1),
  };
  const wasEmpty = useRef(showing === "none");
  useEffect(() => {
    const move = (value: number) =>
      reducedMotion || wasEmpty.current ? value : withSpring(value, recipeSpring.bar);
    box.width.set(move(target.width));
    box.height.set(move(target.height));
    box.top.set(move(target.top));
    const room = showing === "none" ? 0 : 1;
    box.room.set(reducedMotion ? room : withSpring(room, recipeSpring.bar));
    wasEmpty.current = showing === "none";
    // The shared values never change identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.width, target.height, target.top, showing, reducedMotion]);

  const surface = useAnimatedStyle(() => ({
    width: box.width.get(),
    height: box.height.get(),
    top: box.top.get(),
  }));
  const row = useAnimatedStyle(() => ({
    paddingRight: box.room.get() * (BUTTON_WIDTH + spacing.sm),
  }));
  const shade = useSharedValue(0);
  useEffect(() => {
    shade.set(withTiming(open ? 1 : 0, { duration: motionDuration.fast }));
  }, [open, shade]);
  const shadeStyle = useAnimatedStyle(() => ({ opacity: shade.get() * 0.7 }));

  const undo = (entries: readonly RemovedRecipes[]) => {
    setOpen(false);
    setFresh((ids) => {
      const rest = new Set(ids);
      for (const { id } of entries) rest.delete(id);
      return rest;
    });
    onBringBack(entries);
  };
  const waiting = removed.filter(({ id }) => fresh.has(id)).length;

  return (
    <View style={[styles.host, { backgroundColor: colors.bg }, newest && styles.keepsRow]}>
      <Animated.View style={row}>{children}</Animated.View>
      {open && (
        <Pressable
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close the list"
          testID="recipe-undo-backdrop"
          style={styles.backdrop}
        >
          <Animated.View style={[styles.fill, { backgroundColor: colors.bg }, shadeStyle]} />
        </Pressable>
      )}
      {newest && (
        <Animated.View
          testID={`recipe-undo-${showing}`}
          exiting={reducedMotion ? undefined : FadeOut.duration(motionDuration.fast)}
          style={[
            styles.surface,
            {
              right: margin,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: ROW / 2,
              boxShadow:
                showing === "button" ? undefined : "0 6px 20px rgba(27,31,28,0.14)",
            },
            surface,
          ]}
        >
          <Animated.View
            key={showing === "notice" ? newest.id : showing}
            entering={FadeIn.duration(reducedMotion ? 0 : motionDuration.fast)}
            style={[styles.content, { width: showing === "button" ? BUTTON_WIDTH - 2 : width - 2 }]}
          >
            {showing === "button" ? (
              <OpenButton count={removed.length} onPress={() => setOpen(true)} />
            ) : showing === "notice" ? (
              <Notice
                entry={newest}
                waiting={waiting}
                hasPhoto={width >= ROOM_FOR_PHOTO}
                onUndo={() => undo([newest])}
                onOpen={() => setOpen(true)}
              />
            ) : (
              <List
                removed={removed}
                height={listHeight}
                onUndo={undo}
                onClose={() => {
                  setFresh(new Set());
                  setOpen(false);
                }}
              />
            )}
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

function OpenButton({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors, fonts } = useTheme();
  return (
    <RecipePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${count} removed. Bring recipes back`}
      testID="recipe-undo-open"
      style={styles.open}
    >
      <Feather name="corner-up-left" size={17} color={colors.accent} />
      <Text
        maxFontSizeMultiplier={1.2}
        style={[styles.action, { color: colors.accent, fontFamily: fonts.bodyStrong }]}
      >
        {count}
      </Text>
    </RecipePressable>
  );
}

function Notice({
  entry,
  waiting,
  hasPhoto,
  onUndo,
  onOpen,
}: {
  entry: RemovedRecipes;
  /** How many removals the message covers, this one included. */
  waiting: number;
  hasPhoto: boolean;
  onUndo: () => void;
  onOpen: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View style={[styles.notice, !hasPhoto && styles.noPhoto]}>
      <Pressable accessible={false} onPress={onOpen} style={styles.noticeWords}>
        {hasPhoto && <Thumbnail recipe={entry.recipe} size={38} />}
        <Words title={noticeTitle(entry)} detail={noticeDetail(entry)} />
      </Pressable>
      <UndoButton label={noticeDetail(entry)} onPress={onUndo} testID="recipe-undo-latest" />
      <RecipePressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel="Show everything removed"
        testID="recipe-undo-expand"
        style={styles.expand}
      >
        {waiting > 1 && (
          <Text
            maxFontSizeMultiplier={1.2}
            style={[styles.action, { color: colors.textMuted, fontFamily: fonts.bodyStrong }]}
          >
            {waiting}
          </Text>
        )}
        <Feather name="chevron-down" size={18} color={colors.textMuted} />
      </RecipePressable>
    </View>
  );
}

function List({
  removed,
  height,
  onUndo,
  onClose,
}: {
  removed: readonly RemovedRecipes[];
  height: number;
  onUndo: (entries: readonly RemovedRecipes[]) => void;
  onClose: () => void;
}) {
  const { colors, fonts } = useTheme();
  return (
    <View style={{ height: height - 2 }}>
      <View style={styles.listHeader}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.listTitle, { color: colors.text, fontFamily: fonts.bodyStrong }]}
        >
          Removed
        </Text>
        {removed.length > 1 && (
          <RecipePressable
            onPress={() => onUndo(removed)}
            accessibilityRole="button"
            testID="recipe-undo-all"
            style={styles.all}
          >
            <Text style={[styles.action, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
              Undo all
            </Text>
          </RecipePressable>
        )}
        <RecipePressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close the list"
          testID="recipe-undo-close"
          style={styles.close}
        >
          <Feather name="chevron-up" size={18} color={colors.textMuted} />
        </RecipePressable>
      </View>
      <ScrollView>
        {removed.map((entry) => (
          <View key={entry.id} style={styles.listRow}>
            <Thumbnail recipe={entry.recipe} size={48} />
            <Words title={listTitle(entry)} detail={CAUSE[entry.cause]} />
            <UndoButton
              label={listTitle(entry)}
              onPress={() => onUndo([entry])}
              testID={`recipe-undo-row-${entry.recipe.recipe_id}`}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function Thumbnail({ recipe, size }: { recipe: RecipeSuggestion; size: number }) {
  const { colors } = useTheme();
  // A card that was never in view may have no photo yet, and asking for one
  // could start a paid generation.
  return (
    <RecipePhoto
      recipeId={recipe.recipe_id}
      title={recipe.title}
      variant="strip"
      enabled={false}
      style={{
        width: size,
        height: size,
        borderRadius: size === 38 ? radius.pill : radius.md,
        borderColor: colors.photoOutline,
      }}
    />
  );
}

function Words({ title, detail }: { title: string; detail: string }) {
  const { colors, fonts } = useTheme();
  return (
    <View style={styles.words}>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={[styles.title, { color: colors.text, fontFamily: fonts.bodyStrong }]}
      >
        {title}
      </Text>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.body }]}
      >
        {detail}
      </Text>
    </View>
  );
}

function UndoButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors, fonts } = useTheme();
  return (
    <RecipePressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={`Undo: ${label}`}
      testID={testID}
      style={[styles.undo, { backgroundColor: colors.accentSoft }]}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={[styles.action, { color: colors.accent, fontFamily: fonts.bodyStrong }]}
      >
        Undo
      </Text>
    </RecipePressable>
  );
}

const CAUSE: Readonly<Record<RemovedRecipes["cause"], string>> = {
  discarded: "You swiped it away",
  more: "After More like this",
  less: "After Less like this",
  earlier: "Removed earlier",
};

function noticeTitle({ cause, ids }: RemovedRecipes) {
  if (cause === "more") return "Finding more like this";
  if (cause === "less") return "Showing less like this";
  return ids.length > 1 ? "Recipes removed" : "Recipe removed";
}

function noticeDetail({ recipe, ids }: RemovedRecipes) {
  return ids.length > 1 ? `${ids.length} recipes removed` : recipe.title;
}

function listTitle({ cause, recipe, ids }: RemovedRecipes) {
  if (cause === "more") return `${ids.length} other ${ids.length === 1 ? "recipe" : "recipes"}`;
  return ids.length > 1 ? `${recipe.title} + ${ids.length - 1} more` : recipe.title;
}

const styles = StyleSheet.create({
  host: { zIndex: 2 },
  keepsRow: { minHeight: ROW },
  fill: { flex: 1 },
  backdrop: { position: "absolute", top: ROW, left: 0, right: 0, height: 2000 },
  surface: {
    position: "absolute",
    borderWidth: 1,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  content: { position: "absolute", top: 0, right: 0 },
  open: {
    height: ROW - 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  notice: { height: NOTICE_HEIGHT - 2, flexDirection: "row", alignItems: "center", paddingLeft: 7 },
  noPhoto: { paddingLeft: spacing.lg },
  noticeWords: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  expand: {
    minWidth: 44,
    height: 44,
    paddingRight: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  listHeader: {
    height: LIST_HEADER,
    paddingLeft: spacing.lg,
    paddingRight: 4,
    flexDirection: "row",
    alignItems: "center",
  },
  listTitle: { flex: 1, fontSize: fontSize.body, lineHeight: lineHeight.body },
  all: { minHeight: 44, paddingHorizontal: spacing.md, justifyContent: "center" },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  listRow: {
    height: LIST_ROW,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  words: { flex: 1, minWidth: 0 },
  title: { fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  detail: { fontSize: fontSize.label, lineHeight: lineHeight.label },
  action: { fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  undo: {
    height: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
});
