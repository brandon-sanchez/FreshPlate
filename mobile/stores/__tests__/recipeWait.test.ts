import { useRecipeWaitStore } from "@/stores/recipeWait";
import type { RecipeSuggestion } from "@/types/recipes";

const store = () => useRecipeWaitStore.getState();
const recipe = { recipe_id: "r1" } as RecipeSuggestion;

beforeEach(() => store().clear());

describe("recipe wait store", () => {
  it("keeps the first ending of a wait", () => {
    store().begin({ startedAt: 1, steps: [] });
    store().end(1, { kind: "served", at: 3, recipe });
    store().end(1, { kind: "failed", at: 4, retry: jest.fn(), alreadyShown: false });
    expect(store().wait?.ending).toMatchObject({ kind: "served", at: 3 });
  });

  it("ignores an ending for a wait that was replaced", () => {
    store().begin({ startedAt: 1, steps: [] });
    store().begin({ startedAt: 2, steps: [] });
    store().end(1, { kind: "served", at: 3, recipe });
    expect(store().wait).toMatchObject({ startedAt: 2, ending: null });
  });

  it("drops an abandoned wait but keeps one whose recipes arrived", () => {
    store().begin({ startedAt: 1, steps: [] });
    store().abandon(1);
    expect(store().wait).toBeNull();
    store().begin({ startedAt: 2, steps: [] });
    store().end(2, { kind: "served", at: 3, recipe });
    store().abandon(2);
    expect(store().wait?.startedAt).toBe(2);
  });
});
