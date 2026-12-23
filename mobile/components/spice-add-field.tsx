import { useRef, useState, type RefObject } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type ScrollView } from "react-native";
import CheckRow from "@/components/check-row";
import { useKitchenBasicsList } from "@/hooks/useKitchenBasicsList";
import { useScrollAboveKeyboard } from "@/hooks/useScrollAboveKeyboard";
import { useTheme } from "@/hooks/useTheme";
import { findBasic, MAX_NAME_LENGTH, nameKey, type KitchenBasicGroup } from "@/lib/kitchen-basics";
import { resolveName, searchBasics, type BasicSuggestion } from "@/lib/kitchen-basics-search";
import { fontSize, radius, spacing } from "@/constants/theme";

const MAX_SUGGESTIONS = 3;

type SpiceAddFieldProps = {
  /** The group that typed items go into. */
  group: KitchenBasicGroup;
  /** Called with the known item the text names, or else the text itself, tidied. */
  onAdd: (name: string) => void;
  /** The screen's scroll view, which keeps the field and its suggestions above the keyboard. */
  scrollRef: RefObject<ScrollView | null>;
};

/**
 * Renders the box at the end of a group for adding items to it, with
 * suggestions while the person types. Adding clears the box and keeps the
 * keyboard open for the next one.
 */
export default function SpiceAddField({ group, onAdd, scrollRef }: SpiceAddFieldProps) {
  const { colors, fonts } = useTheme();
  const list = useKitchenBasicsList().data ?? [];
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const areaRef = useRef<View>(null);
  const keyboard = useScrollAboveKeyboard(scrollRef, areaRef, spacing.gap);
  const { suggestions, isTypoMatch } = searchBasics(list, draft);
  const canAdd = nameKey(draft) !== "";

  const add = (name: string) => {
    setDraft("");
    onAdd(name);
  };
  const submit = () => {
    if (canAdd) add(resolveName(list, draft));
  };
  const detailOf = ({ name, alias }: BasicSuggestion) => {
    if (isTypoMatch) return "Did you mean this one?";
    if (alias) return `Also called ${alias}`;
    const listed = findBasic(list, name)?.group;
    return listed && listed.id !== group.id ? `In ${listed.name}` : undefined;
  };

  return (
    <View ref={areaRef} onLayout={keyboard.follow}>
      <View
        style={[
          styles.box,
          focused
            ? { borderColor: colors.accent, outlineColor: colors.accent, outlineWidth: 1 }
            : { borderColor: colors.textSubtle },
        ]}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          onFocus={() => {
            setFocused(true);
            keyboard.onFocus();
          }}
          onBlur={() => {
            setFocused(false);
            keyboard.onBlur();
          }}
          submitBehavior="submit"
          returnKeyType="done"
          autoCapitalize="sentences"
          autoComplete="off"
          autoCorrect={false}
          maxLength={MAX_NAME_LENGTH}
          placeholder="+ Add to this group"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={`Add to ${group.name}`}
          style={[styles.input, { color: colors.text, fontFamily: fonts.body }]}
        />
        {canAdd ? (
          <Pressable
            onPress={submit}
            accessibilityRole="button"
            style={({ pressed }) => [styles.add, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.addText, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
              Add
            </Text>
          </Pressable>
        ) : null}
      </View>
      {suggestions.slice(0, MAX_SUGGESTIONS).map((suggestion) => (
        <CheckRow
          key={suggestion.name}
          role="button"
          label={suggestion.name}
          detail={detailOf(suggestion)}
          checked={findBasic(list, suggestion.name)?.basic.onHand ?? false}
          onPress={() => add(suggestion.name)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: 4,
    marginHorizontal: 16,
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 4,
    borderWidth: 1,
    borderRadius: radius.md,
    borderCurve: "continuous",
  },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 12, fontSize: fontSize.body },
  add: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center" },
  addText: { fontSize: fontSize.body },
});
