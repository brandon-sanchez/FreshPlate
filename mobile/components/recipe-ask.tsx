import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { RecipePressable } from "@/components/recipe-motion";
import { card, fontSize, lineHeight, radius, spacing } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { COLLAPSE } from "@/lib/motion";
import { RECIPE_REQUEST_MAX_LENGTH, preferenceLabel } from "@/lib/recipes";
import type { RecipePreferenceKey, RecipePreferences } from "@/types/recipes";

type Question = {
  key: Exclude<RecipePreferenceKey, "occasion">;
  /** The short name on the question's row. */
  label: string;
  options: readonly string[];
};

/** The questions that narrow a request down, in order. Every one is optional. */
export const RECIPE_QUESTIONS: readonly Question[] = [
  {
    key: "meal",
    label: "Meal",
    options: ["Breakfast", "Lunch", "Dinner", "Snack", "Dessert"],
  },
  {
    key: "time",
    label: "Time",
    options: ["<15 min", "<30 min", "<60 min", "I have all night"],
  },
  {
    key: "mood",
    label: "Mood",
    options: ["Comfort", "Light & clean", "Adventurous", "Fancy"],
  },
  {
    key: "cuisine",
    label: "Cuisine",
    options: [
      "Mediterranean",
      "East Asian",
      "Italian",
      "Mexican",
      "South Asian",
      "Whatever works",
    ],
  },
  {
    key: "diet",
    label: "Diet",
    options: ["High protein", "Keto", "Vegan", "Vegetarian", "Gluten-free", "None"],
  },
];

/** How long a picked answer shows before the next question opens, in milliseconds. */
const ADVANCE_DELAY_MS = 130;
/** A closed question's height, in points. */
const QUESTION_HEIGHT = 50;
const INPUT_MIN = 56;
const INPUT_MAX = 122;
/** The character count shows once this many are left. */
const COUNT_FROM = 40;

type RecipeAskProps = {
  /** Unexpired foods the recipes can draw on. */
  foodCount: number;
  /** The request so far. */
  value: RecipePreferences;
  onChange: (value: RecipePreferences) => void;
  /** Starts making recipes for the request. */
  onSubmit: () => void;
  /** Goes back to the recipes on screen. Leave it out when there are none. */
  onClose?: () => void;
  /** Space left and right, in points. */
  margin: number;
  /** Height the tab bar covers at the bottom of the screen, in points. */
  tabBarHeight: number;
};

/**
 * Asks what to cook: a box for the cook's own words, and five optional
 * questions. One question is open at a time, and picking an answer moves on to
 * the next one. The button at the bottom always works, with or without answers.
 */
export default function RecipeAsk({
  foodCount,
  value,
  onChange,
  onSubmit,
  onClose,
  margin,
  tabBarHeight,
}: RecipeAskProps) {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const [openKey, setOpenKey] = useState<Question["key"] | null>(
    () => RECIPE_QUESTIONS.find(({ key }) => !value[key])?.key ?? null,
  );
  const scroller = useRef<ScrollView>(null);
  // Sizes that say where a question ends up once the rows stop moving.
  const sizes = useRef({ top: 0, row: QUESTION_HEIGHT, view: 0, scrolled: 0, panels: new Map<string, number>() });
  const reveal = (key: Question["key"] | null) => {
    const { top, row, view, scrolled, panels } = sizes.current;
    const index = RECIPE_QUESTIONS.findIndex((question) => question.key === key);
    if (index < 0 || view === 0) return;
    const start = top + index * row;
    const end = start + row + (panels.get(RECIPE_QUESTIONS[index].key) ?? 0) + spacing.sm;
    const y = end > scrolled + view ? end - view : start < scrolled ? start - spacing.sm : null;
    if (y !== null) scroller.current?.scrollTo({ y, animated: !reducedMotion });
  };
  const advance = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(advance.current), []);

  const answered = RECIPE_QUESTIONS.some(({ key }) => value[key]);
  const openQuestion = (key: Question["key"] | null) => {
    clearTimeout(advance.current);
    setOpenKey(key);
    reveal(key);
  };
  const pick = (index: number, option: string) => {
    const { key } = RECIPE_QUESTIONS[index];
    const next = { ...value };
    clearTimeout(advance.current);
    if (value[key] === option) {
      delete next[key];
      onChange(next);
      return;
    }
    next[key] = option;
    onChange(next);
    const following = RECIPE_QUESTIONS.slice(index + 1).find((later) => !next[later.key]);
    advance.current = setTimeout(() => openQuestion(following?.key ?? null), ADVANCE_DELAY_MS);
  };
  const clear = () => {
    onChange(value.occasion ? { occasion: value.occasion } : {});
    openQuestion(RECIPE_QUESTIONS[0].key);
  };
  const submit = () => {
    Keyboard.dismiss();
    onSubmit();
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.fill}
    >
      <ScrollView
        ref={scroller}
        testID="recipe-ask"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          sizes.current.scrolled = nativeEvent.contentOffset.y;
        }}
        onLayout={({ nativeEvent }) => {
          sizes.current.view = nativeEvent.layout.height;
        }}
        style={styles.fill}
        contentContainerStyle={{
          paddingHorizontal: margin,
          paddingTop: spacing.sm,
          paddingBottom: spacing.lg,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text, fontFamily: fonts.display }]}
          >
            What sounds good?
          </Text>
          {onClose && (
            <RecipePressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Back to your recipes"
              testID="recipe-ask-close"
              style={[styles.close, { backgroundColor: colors.surfaceAlt }]}
            >
              <Feather name="x" size={18} color={colors.text} />
            </RecipePressable>
          )}
        </View>
        <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.body }]}>
          {foodCount === 1
            ? "You have 1 food to cook with."
            : `You have ${foodCount} foods to cook with.`}
        </Text>
        <RequestBox
          value={value.occasion ?? ""}
          onChange={(occasion) => onChange({ ...value, occasion })}
          onSubmit={submit}
        />
        <View style={styles.sectionRow}>
          <Text style={[styles.section, { color: colors.textMuted, fontFamily: fonts.bodyStrong }]}>
            Narrow it down, if you like
          </Text>
          {answered && (
            <RecipePressable
              onPress={clear}
              accessibilityRole="button"
              accessibilityLabel="Clear answers"
              testID="recipe-ask-clear"
              style={styles.clear}
            >
              <Text style={[styles.section, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
                Clear
              </Text>
            </RecipePressable>
          )}
        </View>
        <View
          onLayout={({ nativeEvent }) => {
            sizes.current.top = nativeEvent.layout.y;
          }}
          style={[card, { backgroundColor: colors.surface }]}
        >
          {RECIPE_QUESTIONS.map((question, index) => (
            <View
              key={question.key}
              style={index > 0 && [styles.divided, { borderColor: colors.border }]}
            >
              <QuestionRow
                question={question}
                answer={value[question.key]}
                open={openKey === question.key}
                onToggle={() =>
                  openQuestion(openKey === question.key ? null : question.key)
                }
                onPick={(option) => pick(index, option)}
                onRowHeight={(height) => {
                  sizes.current.row = height;
                }}
                onPanelHeight={(height) => sizes.current.panels.set(question.key, height)}
              />
            </View>
          ))}
        </View>
      </ScrollView>
      <View
        style={{
          paddingHorizontal: margin,
          paddingTop: spacing.sm,
          paddingBottom: tabBarHeight + spacing.md,
        }}
      >
        <RecipePressable
          onPress={submit}
          accessibilityRole="button"
          testID="recipe-generate"
          style={[styles.submit, { backgroundColor: colors.accent }]}
        >
          <Text style={[styles.submitText, { color: colors.accentInk, fontFamily: fonts.bodyStrong }]}>
            {onClose ? "Make new recipes" : "Make recipes"}
          </Text>
        </RecipePressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function RequestBox({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const { colors, fonts } = useTheme();
  const [focused, setFocused] = useState(false);
  const [height, setHeight] = useState(INPUT_MIN);
  const left = RECIPE_REQUEST_MAX_LENGTH - value.length;
  return (
    <View style={styles.box}>
      <TextInput
        testID="recipe-session-context"
        value={value}
        onChangeText={(text) => {
          if (text === "") setHeight(INPUT_MIN);
          onChange(text);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onContentSizeChange={({ nativeEvent }) =>
          setHeight(Math.min(INPUT_MAX, Math.max(INPUT_MIN, nativeEvent.contentSize.height)))
        }
        placeholder="Cozy pasta, date night, no oven…"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="What you feel like eating"
        accessibilityHint="Optional"
        multiline
        maxLength={RECIPE_REQUEST_MAX_LENGTH}
        returnKeyType="go"
        submitBehavior="submit"
        onSubmitEditing={onSubmit}
        style={[
          styles.input,
          {
            height,
            color: colors.text,
            fontFamily: fonts.body,
            backgroundColor: colors.surface,
            borderColor: focused ? colors.accent : colors.border,
          },
        ]}
      />
      {left <= COUNT_FROM && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.count, { color: colors.textMuted, fontFamily: fonts.body }]}
        >
          {left} {left === 1 ? "character" : "characters"} left
        </Text>
      )}
    </View>
  );
}

function QuestionRow({
  question,
  answer,
  open,
  onToggle,
  onPick,
  onRowHeight,
  onPanelHeight,
}: {
  question: Question;
  answer: string | undefined;
  open: boolean;
  onToggle: () => void;
  onPick: (option: string) => void;
  onRowHeight: (height: number) => void;
  onPanelHeight: (height: number) => void;
}) {
  const { colors, fonts } = useTheme();
  const reducedMotion = useReducedMotion();
  const [height, setHeight] = useState(0);
  const openness = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    openness.set(reducedMotion ? Number(open) : withTiming(Number(open), COLLAPSE));
  }, [open, openness, reducedMotion]);
  const panel = useAnimatedStyle(
    () => ({ height: height * openness.get(), opacity: openness.get() }),
    [height],
  );
  const chevron = useAnimatedStyle(() => ({
    transform: [{ rotate: `${openness.get() * 180}deg` }],
  }));
  return (
    <>
      <RecipePressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${question.label}, ${answer ? preferenceLabel(answer) : "any"}`}
        aria-expanded={open}
        onLayout={(event) => onRowHeight(event.nativeEvent.layout.height)}
        testID={`recipe-question-${question.key}`}
        style={styles.question}
      >
        <Text style={[styles.questionLabel, { color: colors.text, fontFamily: fonts.bodyStrong }]}>
          {question.label}
        </Text>
        <Text
          numberOfLines={1}
          style={[
            styles.answer,
            {
              color: answer ? colors.accent : colors.textMuted,
              fontFamily: answer ? fonts.bodyStrong : fonts.body,
            },
          ]}
        >
          {answer ? preferenceLabel(answer) : "Any"}
        </Text>
        <Animated.View style={chevron}>
          <Feather name="chevron-down" size={18} color={colors.textMuted} />
        </Animated.View>
      </RecipePressable>
      <Animated.View
        pointerEvents={open ? "auto" : "none"}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        aria-hidden={!open}
        style={[styles.panel, panel]}
      >
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={question.label}
          onLayout={(event) => {
            setHeight(event.nativeEvent.layout.height);
            onPanelHeight(event.nativeEvent.layout.height);
          }}
          style={styles.options}
        >
          {question.options.map((option) => {
            const selected = option === answer;
            return (
              <RecipePressable
                key={option}
                onPress={() => onPick(option)}
                tabIndex={open ? 0 : -1}
                accessibilityRole="radio"
                accessibilityLabel={preferenceLabel(option)}
                aria-checked={selected}
                testID={`recipe-option-${question.key}-${option}`}
                style={[
                  styles.option,
                  {
                    backgroundColor: selected ? colors.accent : colors.surfaceAlt,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.optionText,
                    {
                      color: selected ? colors.accentInk : colors.text,
                      fontFamily: fonts.bodyStrong,
                    },
                  ]}
                >
                  {preferenceLabel(option)}
                </Text>
              </RecipePressable>
            );
          })}
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  title: {
    flex: 1,
    fontSize: fontSize.largeTitle,
    lineHeight: lineHeight.largeTitle,
    letterSpacing: -0.6,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  subtitle: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  box: { marginTop: spacing.lg },
  input: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: 17,
    paddingBottom: spacing.lg,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    textAlignVertical: "top",
  },
  count: {
    fontSize: fontSize.label,
    lineHeight: lineHeight.label,
    marginTop: 6,
    textAlign: "right",
  },
  sectionRow: {
    minHeight: 44,
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  section: { fontSize: fontSize.label, lineHeight: lineHeight.label },
  clear: { minWidth: 44, minHeight: 44, alignItems: "flex-end", justifyContent: "center" },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  question: {
    minHeight: QUESTION_HEIGHT,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  questionLabel: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  answer: {
    flex: 1,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    textAlign: "right",
  },
  panel: { overflow: "hidden" },
  options: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: 2,
    paddingBottom: spacing.rowPad,
  },
  option: {
    minHeight: 44,
    paddingHorizontal: spacing.rowPad,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  optionText: { fontSize: fontSize.callout, lineHeight: lineHeight.callout },
  submit: {
    minHeight: 52,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  submitText: { fontSize: fontSize.body, lineHeight: lineHeight.body },
});
