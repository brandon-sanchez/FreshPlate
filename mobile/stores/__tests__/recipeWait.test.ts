import { create } from "zustand";
import {
  bindRecipeWaitAuthLifecycle,
  useRecipeWaitStore,
} from "@/stores/recipeWait";
import type { RecipeSuggestion } from "@/types/recipes";

const store = () => useRecipeWaitStore.getState();
const recipe = { recipe_id: "r1" } as RecipeSuggestion;

beforeEach(() => useRecipeWaitStore.setState({ wait: null }));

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

  it("keeps a newer wait when an older one is cleared", () => {
    store().begin({ startedAt: 1, steps: [] });
    store().begin({ startedAt: 2, steps: [] });
    store().clear(1);
    expect(store().wait?.startedAt).toBe(2);
    store().clear(2);
    expect(store().wait).toBeNull();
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

describe("bindRecipeWaitAuthLifecycle", () => {
  const signedIn = { user: { id: "u1" }, householdId: "h1" };

  it.each([
    ["signing out", { user: null, householdId: null }],
    ["changing household", { user: { id: "u1" }, householdId: "h2" }],
  ])("drops arrived recipes on %s", (_, next) => {
    const auth = create<{
      user: { id: string } | null;
      householdId: string | null;
    }>(() => signedIn);
    const unbind = bindRecipeWaitAuthLifecycle(auth);
    store().begin({ startedAt: 1, steps: [] });
    store().end(1, { kind: "served", at: 3, recipe });

    auth.setState({ user: { id: "u1" } });
    expect(store().wait).not.toBeNull();
    auth.setState(next);
    expect(store().wait).toBeNull();
    unbind();
  });
});
