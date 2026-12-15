import type { RecipeFeedSessionRequest } from "@/types/recipes";

const mockApiFetch = jest.fn();

jest.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

import {
  createRecipeFeedSession,
  fetchLatestRecipeFeed,
  fetchRecipeFeedPage,
  RECIPE_FEED_REQUEST_TIMEOUT_MS,
} from "@/lib/recipe-feed-api";

const STEPS_PATH = (recipeId: string) =>
  `/api/recipes/sessions/session-1/recipes/${recipeId}/steps`;

function card(recipeId: string, stepsStatus?: "pending" | "ready" | "failed") {
  const ready = (stepsStatus ?? "ready") === "ready";
  return {
    recipe_id: recipeId,
    title: recipeId,
    steps: ready ? ["Cook it."] : [],
    ...(stepsStatus && { steps_status: stepsStatus }),
    image: { status: "ready", url: `https://photos.test/${recipeId}` },
  };
}

function feed(...cards: ReturnType<typeof card>[]) {
  return { data: { session_id: "session-1", recipes: cards, next_cursor: "3" } };
}

const request: RecipeFeedSessionRequest = {
  household_id: "household-1",
  preferences: {},
};

describe("recipe feed API", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
  });

  it("aborts a session request at the mobile deadline", async () => {
    jest.useFakeTimers();
    mockApiFetch.mockImplementation(
      (_path: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("Aborted")));
        }),
    );

    const pending = createRecipeFeedSession(request);
    jest.advanceTimersByTime(RECIPE_FEED_REQUEST_TIMEOUT_MS);

    await expect(pending).rejects.toThrow("Aborted");
    jest.useRealTimers();
  });

  it("sends a page's steering only when there is some", async () => {
    mockApiFetch.mockResolvedValue({});
    const steering = { more_like: ["recipe-1"], less_like: [] };

    await fetchRecipeFeedPage({ sessionId: "session-1", cursor: "5" });
    await fetchRecipeFeedPage({ sessionId: "session-1", cursor: "10", steering });

    const bodies = mockApiFetch.mock.calls.map(
      ([, init]: [string, RequestInit]) => JSON.parse(String(init.body)),
    );
    expect(bodies).toEqual([
      { cursor: "5", limit: 5 },
      { cursor: "10", limit: 5, steering },
    ]);
  });

  it("keeps only the stored answers the app asks about", async () => {
    mockApiFetch.mockResolvedValue({
      data: {
        session_id: "session-1",
        recipes: [],
        next_cursor: null,
        has_more: false,
        ready_count: 0,
        empty_reason: null,
        requested_dish: "meal",
        preferences: { meal: "Dinner", time: 30, extra: "x", diet: "Vegan" },
      },
    });

    const response = await fetchLatestRecipeFeed();

    expect(mockApiFetch.mock.calls[0][0]).toBe("/api/recipes/sessions/latest");
    expect(response.data?.preferences).toEqual({ meal: "Dinner", diet: "Vegan" });
  });

  it("reads no session as none", async () => {
    mockApiFetch.mockResolvedValue({ data: null });

    await expect(fetchLatestRecipeFeed()).resolves.toEqual({ data: null });
  });

  it("asks for nothing more when every card has its steps", async () => {
    mockApiFetch.mockResolvedValue(feed(card("a"), card("b", "ready")));

    const response = await createRecipeFeedSession(request);

    expect(response.data.recipes.map((recipe) => recipe.recipe_id)).toEqual([
      "a",
      "b",
    ]);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it.each(["pending", "failed"] as const)(
    "waits for the steps of a %s card and keeps its photo and place",
    async (status) => {
      const { image: _image, ...written } = card("b", "ready");
      mockApiFetch.mockImplementation(async (path: string) =>
        path === STEPS_PATH("b")
          ? { data: written }
          : feed(card("a"), card("b", status), card("c")),
      );

      const response = await fetchRecipeFeedPage({
        sessionId: "session-1",
        cursor: "0",
      });

      expect(response.data.recipes).toEqual([card("a"), card("b", "ready"), card("c")]);
      expect(mockApiFetch).toHaveBeenCalledTimes(2);
      expect(mockApiFetch.mock.calls[1][1].method).toBe("POST");
    },
  );

  it("leaves out a card whose steps still can't be written", async () => {
    const { image: _image, ...stillFailed } = card("a", "failed");
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === STEPS_PATH("a")) return { data: stillFailed };
      if (path === STEPS_PATH("b")) throw new Error("503");
      return feed(card("a", "pending"), card("b", "pending"), card("c"));
    });

    const response = await createRecipeFeedSession(request);

    expect(response.data.recipes).toEqual([card("c")]);
    expect(response.data.next_cursor).toBe("3");
  });

  it("restores only the cards whose steps are ready, without asking", async () => {
    mockApiFetch.mockResolvedValue({
      data: { ...feed(card("a"), card("b", "pending")).data, preferences: {} },
    });

    const restored = await fetchLatestRecipeFeed();

    expect(restored.data?.recipes).toEqual([card("a")]);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });
});
