import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { RecipePressable } from "@/components/recipe-motion";
import { card, fontSize, radius, spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { RECIPE_REQUEST_MAX_LENGTH } from "@/lib/recipes";
import { useRecipeRequestStore } from "@/stores/recipeRequest";

/**
 * Home's one-line "What do you want to cook?" box. Its button and the
 * keyboard's Send key hand the request to the Recipes tab through the recipe
 * request store. Typing alone sends nothing.
 */
export default function HomePrompt() {
  const { colors, fonts } = useTheme();
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const submitRecipeRequest = useRecipeRequestStore((s) => s.submit);
  const canSend = prompt.trim().length > 0;

  const handleSubmit = () => {
    if (!canSend) return;
    submitRecipeRequest(prompt);
    setPrompt("");
    router.push("/(tabs)/recipes");
  };

  return (
    <View style={[styles.box, { backgroundColor: colors.surface }]}>
      <TextInput
        value={prompt}
        onChangeText={setPrompt}
        onSubmitEditing={handleSubmit}
        returnKeyType="send"
        enablesReturnKeyAutomatically
        placeholder="What do you want to cook?"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="What do you want to cook?"
        maxLength={RECIPE_REQUEST_MAX_LENGTH}
        style={[styles.input, { color: colors.text, fontFamily: fonts.body }]}
      />
      <RecipePressable
        onPress={handleSubmit}
        disabled={!canSend}
        accessibilityRole="button"
        accessibilityLabel="Generate recipes for this request"
        accessibilityState={{ disabled: !canSend }}
        style={[
          styles.send,
          { backgroundColor: canSend ? colors.accent : colors.surfaceAlt },
        ]}
      >
        <FontAwesome
          name="arrow-up"
          size={15}
          color={canSend ? colors.accentInk : colors.textMuted}
        />
      </RecipePressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    ...card,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 52,
    borderRadius: radius.pill,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xs,
  },
  input: { flex: 1, minHeight: 44, padding: 0, fontSize: fontSize.body },
  send: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
});
