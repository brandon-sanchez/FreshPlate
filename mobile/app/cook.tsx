import { type ReactNode, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import Toast from "@/lib/toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CookChecklist from "@/components/cook-checklist";
import CookSuccess from "@/components/cook-success";
import { RecipeView, cookFooterTop } from "@/components/recipe-detail";
import { ToastHost } from "@/components/toastConfig";
import { useActiveCook } from "@/hooks/useActiveCook";
import { useSavedRecipes } from "@/hooks/useSavedRecipes";
import type { RecipeSuggestion } from "@/types/recipes";

type Stage =
  | { kind: "recipe" }
  | { kind: "checklist" }
  // Holds the recipe because confirming clears the active cook.
  | { kind: "done"; recipe: RecipeSuggestion };

/**
 * Shows the active cook's recipe, reachable from the "Cooking" banner after
 * any restart, its done-cooking checklist, and the success screen after the
 * cook is confirmed. The `stage=checklist` param opens the checklist first.
 * Confirming shows the success screen, with the "Who ate?" sheet over it when
 * the cook event's id is known. The success screen offers to save the recipe,
 * then goes to Inventory, where the deducted stock shows.
 * The screen closes if the cook ends any other way.
 */
export default function CookScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ stage?: string }>();
  const [stage, setStage] = useState<Stage>({
    kind: params.stage === "checklist" ? "checklist" : "recipe",
  });
  const insets = useSafeAreaInsets();
  const sheetOpen = !useIsFocused();
  const cook = useActiveCook();
  const saved = useSavedRecipes();
  const recipe = cook.activeCook?.recipe ?? null;

  useEffect(() => {
    if (recipe || stage.kind === "done") return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [recipe, stage.kind, router]);

  const toggleSave = (target: RecipeSuggestion, isSaved: boolean) => {
    void saved.toggle({ recipe: target, saved: isSaved }).catch(() => {
      Toast.show({
        type: "error",
        text1: "Couldn't update saved recipes",
        text2: "Check your connection and try again.",
      });
    });
  };

  const finishCook = (confirmed: RecipeSuggestion, cookEventId: string | null) => {
    setStage({ kind: "done", recipe: confirmed });
    if (cookEventId) router.push({ pathname: "/who-ate", params: { cookEventId } });
  };

  let content: ReactNode;
  if (stage.kind === "done") {
    content = (
      <CookSuccess
        isSaved={saved.savedIds.has(stage.recipe.recipe_id)}
        isSaving={saved.isToggling}
        onSave={() => toggleSave(stage.recipe, false)}
        onDone={() => router.dismissTo("/(tabs)/inventory")}
        holdAutoReturn={sheetOpen}
      />
    );
  } else if (!recipe) {
    return null;
  } else if (stage.kind === "checklist") {
    content = (
      <CookChecklist
        onBack={() => setStage({ kind: "recipe" })}
        onConfirmed={finishCook}
      />
    );
  } else {
    content = (
      <RecipeView
        recipe={recipe}
        isSaved={saved.savedIds.has(recipe.recipe_id)}
        isSavePending={saved.isToggling}
        onToggleSave={toggleSave}
        onClose={() => router.back()}
        cooking
        cookPending={cook.pending}
        onCook={() => undefined}
        onDoneCooking={() => setStage({ kind: "checklist" })}
      />
    );
  }

  // iOS presents this fullScreenModal above the root view, which hides the
  // app-level toast host, so the screen mounts its own.
  return (
    <>
      {content}
      <ToastHost bottomInset={cookFooterTop(insets.bottom)} />
    </>
  );
}
