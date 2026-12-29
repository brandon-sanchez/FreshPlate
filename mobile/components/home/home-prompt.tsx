import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { fontSize, radius } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { RECIPE_REQUEST_MAX_LENGTH } from "@/lib/recipes";
import { useRecipeRequestStore } from "@/stores/recipeRequest";

/**
 * Home's "What do you want to cook?" box. Sending hands the request to the
 * Recipes tab through the recipe request store; "Ask me instead" opens Recipes
 * without one. Typing alone sends nothing.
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
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: 18,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: radius.sm,
            backgroundColor: colors.accent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <FontAwesome name="magic" size={14} color={colors.accentInk} />
        </View>
        <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.body, color: colors.text }}>
          What do you want to cook?
        </Text>
      </View>

      <TextInput
        value={prompt}
        onChangeText={setPrompt}
        placeholder="Tell me what you're in the mood for…"
        placeholderTextColor={colors.textSubtle}
        accessibilityLabel="What do you want to cook?"
        multiline
        maxLength={RECIPE_REQUEST_MAX_LENGTH}
        style={{
          fontFamily: fonts.body,
          fontSize: fontSize.heading,
          color: colors.text,
          marginTop: 12,
          minHeight: 66,
          padding: 0,
          textAlignVertical: "top",
        }}
      />

      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Pressable
          onPress={() => router.push("/(tabs)/recipes")}
          accessibilityRole="button"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            height: 30,
            paddingHorizontal: 12,
            borderRadius: radius.pill,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <FontAwesome name="list" size={12} color={colors.textMuted} />
          <Text style={{ fontFamily: fonts.bodyStrong, fontSize: fontSize.label, color: colors.textMuted }}>
            Ask me instead
          </Text>
        </Pressable>
        <Pressable
          onPress={handleSubmit}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Generate recipes for this request"
          accessibilityState={{ disabled: !canSend }}
          style={{
            width: 34,
            height: 34,
            borderRadius: radius.pill,
            backgroundColor: canSend ? colors.accent : colors.surfaceAlt,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <FontAwesome
            name="arrow-up"
            size={14}
            color={canSend ? colors.accentInk : colors.textMuted}
          />
        </Pressable>
      </View>
    </View>
  );
}
