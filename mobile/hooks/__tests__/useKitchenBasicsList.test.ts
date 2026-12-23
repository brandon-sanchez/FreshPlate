import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Toast from "@/lib/toast";
import { fakeKitchenBasics } from "@/test-utils/fakeKitchenBasics";

const mockServer: { current: ReturnType<typeof fakeKitchenBasics> } = {
  current: null as never,
};
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => mockServer.current.supabase.from(table),
    rpc: (name: string, args: never) => mockServer.current.supabase.rpc(name, args),
  },
}));
jest.mock("@/lib/toast", () => ({ __esModule: true, default: { show: jest.fn(), hide: jest.fn() } }));
let mockNextId = 1;
jest.mock("expo-crypto", () => ({ randomUUID: () => `new-${mockNextId++}` }));

const mockHousehold = { current: "household-1" as string | null };
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (state: { householdId: string | null }) => unknown) =>
    selector({ householdId: mockHousehold.current }),
}));

import {
  useKitchenBasicsEditor,
  useKitchenBasicsList,
  type KitchenBasicsEditor,
} from "@/hooks/useKitchenBasicsList";
import {
  addGroup,
  allBasics,
  removeBasic,
  renameBasic,
  renameGroup,
  type Edit,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";

const LIST: KitchenBasicsList = [
  {
    id: "everyday",
    name: "Everyday spices",
    basics: [
      { id: "cumin", name: "Cumin", onHand: true },
      { id: "paprika", name: "Paprika", onHand: false },
    ],
  },
  { id: "herbs", name: "Dried herbs", basics: [{ id: "thyme", name: "Thyme", onHand: false }] },
];

const showToast = Toast.show as jest.Mock;
const CHANGED = {
  type: "error",
  text1: "Your list changed on another phone",
  text2: "This is the latest. Try your change again.",
};
let client: QueryClient;

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(QueryClientProvider, { client }, children);
}

function outline(list: KitchenBasicsList | undefined) {
  return list?.map(
    (g) => `${g.name}: ${g.basics.map((b) => (b.onHand ? `✓${b.name}` : b.name)).join(", ")}`,
  );
}

async function setup() {
  const view = renderHook(
    () => {
      const { data } = useKitchenBasicsList();
      return { list: data, editor: useKitchenBasicsEditor() };
    },
    { wrapper },
  );
  await waitFor(() => expect(view.result.current.list).toBeDefined());
  return {
    editor: () => view.result.current.editor,
    shown: () => outline(view.result.current.list),
  };
}

const stored = () => outline(mockServer.current.stored());
const lastToast = () => showToast.mock.calls.at(-1)?.[0];
const undo = () => tap(() => lastToast().props.onUndo());
const tap = (run: () => unknown) => act(async () => void run());
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const errorToasts = () =>
  showToast.mock.calls.map(([toast]) => toast).filter(({ type }) => type !== "undo");
const remove = (id: string) => (list: KitchenBasicsList): Edit => removeBasic(list, id);
const addNamed = (id: string, name: string) => (list: KitchenBasicsList): Edit =>
  addGroup(list, { id, name });

// Delivers query updates on a microtask, so an awaited act sees them.
beforeAll(() => notifyManager.setScheduler(queueMicrotask));

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: 0 } },
  });
  mockServer.current = fakeKitchenBasics(LIST);
  mockNextId = 1;
  mockHousehold.current = "household-1";
  showToast.mockReset();
});

afterEach(() => client.clear());

describe("reading", () => {
  it("returns groups and items in their saved order", async () => {
    const { shown } = await setup();
    expect(shown()).toEqual(["Everyday spices: ✓Cumin, Paprika", "Dried herbs: Thyme"]);
  });

  it("waits for a household", () => {
    mockHousehold.current = null;
    const { result } = renderHook(() => useKitchenBasicsList(), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("reports a failed read", async () => {
    mockServer.current.failNext("offline");
    const { result } = renderHook(() => useKitchenBasicsList(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("ticking", () => {
  it("shows before the save answers, and writes only that item", async () => {
    const { editor, shown } = await setup();
    const release = mockServer.current.hold();
    await tap(() => editor().setOnHand("paprika", true));
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, ✓Paprika");
    expect(stored()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");

    await act(async () => release());
    await settle();
    expect(mockServer.current.writes).toEqual(["tick paprika"]);
    expect(showToast).not.toHaveBeenCalled();
  });

  it("goes back with a toast when it can't be saved", async () => {
    const { editor, shown } = await setup();
    mockServer.current.failNext("offline");
    await tap(() => editor().setOnHand("paprika", true));
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    expect(lastToast()).toEqual({
      type: "error",
      text1: "Couldn't update Paprika",
      text2: "Check your connection and try again.",
    });
  });

  it("says when recipes can't use any more", async () => {
    const { editor, shown } = await setup();
    mockServer.current.failNext("KITCHEN_BASICS_FULL");
    await tap(() => editor().setOnHand("paprika", true));
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    expect(lastToast()).toMatchObject({ type: "info", text1: "That's as many as recipes can use" });
  });

  it("saves the last of several quick taps", async () => {
    const { editor, shown } = await setup();
    const release = mockServer.current.hold();
    await tap(() => editor().setOnHand("paprika", true));
    await settle();
    await tap(() => editor().setOnHand("paprika", false));
    await act(async () => release());
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    expect(stored()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
  });

  it("says so when another phone removed the item", async () => {
    const { editor, shown } = await setup();
    mockServer.current.changeElsewhere((list) => list.slice(1));
    await tap(() => editor().setOnHand("paprika", true));
    await settle();
    expect(lastToast()).toEqual(CHANGED);
    expect(shown()).toEqual(["Dried herbs: Thyme"]);
  });
});

describe("changing the arrangement", () => {
  it("shows before the save answers, then saves, and offers Undo for five seconds", async () => {
    const { editor, shown } = await setup();
    const release = mockServer.current.hold();
    let refusal: unknown;
    await tap(() => (refusal = editor().change(remove("cumin"), "Removed Cumin")));
    expect(refusal).toBeNull();
    expect(shown()?.[0]).toBe("Everyday spices: Paprika");
    await act(async () => release());
    await settle();
    expect(stored()?.[0]).toBe("Everyday spices: Paprika");
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: "undo", text1: "Removed Cumin", visibilityTime: 5000 }),
    );
  });

  it("changes nothing when the edit is refused", async () => {
    const { editor } = await setup();
    let refusal: unknown;
    await tap(
      () =>
        (refusal = editor().change((l) => renameGroup(l, "herbs", "everyday spices"), "Saved")),
    );
    await settle();
    expect(refusal).toBe("duplicate");
    expect(mockServer.current.writes).toEqual([]);
    expect(showToast).not.toHaveBeenCalled();
  });

  it("saves quick edits without colliding with itself", async () => {
    const { editor } = await setup();
    const release = mockServer.current.hold();
    await tap(() => editor().change(addNamed("g1", "Baking"), "Added Baking"));
    await settle();
    await tap(() => editor().change(addNamed("g2", "Grilling"), "Added Grilling"));
    await tap(() => editor().setOnHand("thyme", true));
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await act(async () => release());
    await settle();
    expect(stored()).toEqual([
      "Everyday spices: Paprika",
      "Dried herbs: ✓Thyme",
      "Baking: ",
      "Grilling: ",
    ]);
    expect(showToast.mock.calls.filter(([t]) => t.type === "error")).toEqual([]);
  });

  it("saves a tick on an item whose own save is still on its way", async () => {
    const { editor } = await setup();
    const release = mockServer.current.hold();
    let added: unknown;
    await tap(() => (added = editor().add("Sumac", "herbs")));
    await settle();
    await tap(() => editor().setOnHand((added as { basicId: string }).basicId, false));
    await act(async () => release());
    await settle();
    expect(stored()?.[1]).toBe("Dried herbs: Thyme, Sumac");
  });

  it("goes back to what is stored when a save fails, and says so once", async () => {
    const { editor, shown } = await setup();
    const release = mockServer.current.hold();
    mockServer.current.failNext("offline");
    await tap(() => {
      editor().change(remove("cumin"), "Removed Cumin");
      editor().change(addNamed("g1", "Baking"), "Added Baking");
    });
    await act(async () => release());
    await settle();
    expect(shown()).toEqual(["Everyday spices: ✓Cumin, Paprika", "Dried herbs: Thyme"]);
    expect(stored()).toEqual(shown());
    expect(showToast.mock.calls.filter(([t]) => t.type === "error")).toEqual([
      [
        {
          type: "error",
          text1: "Couldn't save 2 of your changes",
          text2: "Check your connection and try again.",
        },
      ],
    ]);
  });

  it("reloads and says so when another phone changed the list first", async () => {
    const { editor, shown } = await setup();
    mockServer.current.changeElsewhere((list) => [list[0], { ...list[1], name: "Herbs" }]);
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    expect(shown()).toEqual(["Everyday spices: ✓Cumin, Paprika", "Herbs: Thyme"]);
    expect(lastToast()).toEqual(CHANGED);

    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    expect(stored()).toEqual(["Everyday spices: Paprika", "Herbs: Thyme"]);
  });

  it("keeps an unsaved edit when the list is read again meanwhile", async () => {
    const { editor, shown } = await setup();
    const release = mockServer.current.hold();
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    await tap(() => client.refetchQueries());
    await act(async () => release());
    expect(shown()?.[0]).toBe("Everyday spices: Paprika");
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: Paprika");
  });
});

describe("an edit made before the list reloads", () => {
  it("is kept when another phone's change makes the save before it fail", async () => {
    const { editor, shown } = await setup();
    mockServer.current.changeElsewhere((list) => [list[0], { ...list[1], name: "Herbs" }]);
    const releaseReads = mockServer.current.holdAnswers("read");
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    expect(errorToasts()).toEqual([]);

    await tap(() => editor().change(addNamed("g1", "Baking"), "Added Baking"));
    await act(async () => releaseReads());
    await settle();
    expect(stored()).toEqual(["Everyday spices: ✓Cumin, Paprika", "Herbs: Thyme", "Baking: "]);
    expect(shown()).toEqual(stored());
    expect(errorToasts()).toEqual([CHANGED]);
  });

  it("is dropped when another phone removed what it edits", async () => {
    const { editor, shown } = await setup();
    mockServer.current.changeElsewhere((list) => [list[0], { ...list[1], basics: [] }]);
    mockServer.current.storeNextWriteButReportFailure();
    const releaseReads = mockServer.current.holdAnswers("read");
    await tap(() => editor().setOnHand("paprika", true));
    await settle();
    await tap(() => editor().change((l) => renameBasic(l, "thyme", "Lemon thyme"), "Saved"));
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await act(async () => releaseReads());
    await settle();
    expect(stored()).toEqual(["Everyday spices: ✓Paprika", "Dried herbs: "]);
    expect(shown()).toEqual(stored());
    expect(errorToasts()).toEqual([CHANGED]);
  });

  it("is kept when the save before it was stored but its answer was lost", async () => {
    const { editor, shown } = await setup();
    mockServer.current.storeNextWriteButReportFailure();
    const releaseReads = mockServer.current.holdAnswers("read");
    await tap(() => editor().change(addNamed("g1", "Baking"), "Added Baking"));
    await settle();
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await act(async () => releaseReads());
    await settle();
    expect(stored()).toEqual(["Everyday spices: Paprika", "Dried herbs: Thyme", "Baking: "]);
    expect(shown()).toEqual(stored());
    expect(errorToasts()).toEqual([]);
  });

  it("reloads first once the connection is back", async () => {
    const { editor, shown } = await setup();
    mockServer.current.failNext("offline", 3);
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    expect(shown()).toEqual(["Everyday spices: ✓Cumin, Paprika", "Dried herbs: Thyme"]);
    expect(errorToasts()).toHaveLength(1);

    mockServer.current.changeElsewhere((list) => [list[0], { ...list[1], name: "Herbs" }]);
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    expect(stored()).toEqual(["Everyday spices: Paprika", "Herbs: Thyme"]);
    expect(errorToasts()).toHaveLength(1);
  });
});

describe("losing several edits at once", () => {
  const NO_CONNECTION = "Network request failed";
  const RETRY = "Check your connection and try again.";

  it("names no number for a single move", async () => {
    const { editor } = await setup();
    mockServer.current.failNext(NO_CONNECTION, 2);

    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();

    expect(errorToasts()).toEqual([
      { type: "error", text1: "Couldn't save your changes", text2: RETRY },
    ]);
  });

  it("counts every tick dropped when neither the save nor the reload gets through", async () => {
    const { editor, shown } = await setup();
    mockServer.current.failNext(NO_CONNECTION, 2);

    await tap(() => {
      editor().setOnHand("cumin", false);
      editor().setOnHand("paprika", true);
      editor().setOnHand("thyme", true);
    });
    await settle();

    expect(errorToasts()).toEqual([
      { type: "error", text1: "Couldn't save 3 of your changes", text2: RETRY },
    ]);
    expect(shown()).toEqual(outline(LIST));
  });

  it("counts a rename dropped behind a tick", async () => {
    const { editor, shown } = await setup();
    mockServer.current.failNext(NO_CONNECTION, 2);

    await tap(() => {
      editor().setOnHand("paprika", true);
      editor().change((list) => renameGroup(list, "herbs", "Leaves"), "Saved");
    });
    await settle();

    expect(errorToasts()).toEqual([
      { type: "error", text1: "Couldn't save 2 of your changes", text2: RETRY },
    ]);
    expect(shown()).toEqual(outline(LIST));
  });

  it("counts only the edits it drops, not one that is saved after them", async () => {
    const { editor } = await setup();
    mockServer.current.failNext(NO_CONNECTION);

    await tap(() => {
      editor().change((list) => renameGroup(list, "herbs", "Leaves"), "Saved");
      editor().change(remove("cumin"), "Removed Cumin");
      editor().setOnHand("paprika", true);
    });
    await settle();

    expect(errorToasts()).toEqual([
      { type: "error", text1: "Couldn't save 2 of your changes", text2: RETRY },
    ]);
    expect(stored()).toEqual(["Everyday spices: ✓Cumin, ✓Paprika", "Dried herbs: Thyme"]);
  });

  it("counts them when another phone's change drops them", async () => {
    const { editor } = await setup();
    mockServer.current.changeElsewhere((list) => [list[0]]);

    await tap(() => {
      editor().change((list) => renameGroup(list, "herbs", "Leaves"), "Saved");
      editor().change(remove("cumin"), "Removed Cumin");
    });
    await settle();

    expect(errorToasts()).toEqual([
      { ...CHANGED, text2: "This is the latest. Try your 2 changes again." },
    ]);
  });
});

describe("with as many on hand as recipes can use", () => {
  async function setupFull() {
    const full = [LIST[0], { ...LIST[1], basics: [{ id: "thyme", name: "Thyme", onHand: true }] }];
    mockServer.current = fakeKitchenBasics(full, { maxOnHand: 2 });
    return setup();
  }

  it.each<[string, (editor: KitchenBasicsEditor) => void, string]>([
    ["tick", (e) => e.setOnHand("paprika", true), "Everyday spices: ✓Cumin, ✓Paprika"],
    ["add", (e) => e.add("Sumac", "everyday"), "Everyday spices: ✓Cumin, Paprika, ✓Sumac"],
  ])("saves an untick before the %s that takes its place", async (_name, edit, everyday) => {
    const { editor } = await setupFull();
    const release = mockServer.current.hold();
    await tap(() => editor().change(addNamed("g1", "Baking"), "Added Baking"));
    await settle();
    await tap(() => editor().setOnHand("thyme", false));
    await tap(() => edit(editor()));
    await act(async () => release());
    await settle();
    expect(stored()).toEqual([everyday, "Dried herbs: Thyme", "Baking: "]);
    expect(errorToasts()).toEqual([]);
  });

  it("drops only the add that is refused, not the edits that shared its save", async () => {
    const { editor, shown } = await setupFull();
    const release = mockServer.current.hold();
    await tap(() => editor().change(addNamed("g1", "Baking"), "Added Baking"));
    await settle();
    await tap(() => {
      editor().change((l) => renameGroup(l, "herbs", "Herbs"), "Saved");
      editor().add("Sumac", "herbs");
      editor().change(remove("paprika"), "Removed Paprika");
    });
    await act(async () => release());
    await settle();
    expect(stored()).toEqual(["Everyday spices: ✓Cumin", "Herbs: ✓Thyme", "Baking: "]);
    expect(shown()).toEqual(stored());
    expect(errorToasts()).toEqual([
      expect.objectContaining({ text1: "That's as many as recipes can use" }),
    ]);
  });
});

describe("reading while a save runs", () => {
  it("keeps a tick taken back before the save answers", async () => {
    const { editor, shown } = await setup();
    const releaseTicks = mockServer.current.holdAnswers("tick");
    await tap(() => editor().setOnHand("cumin", false));
    await settle();
    await tap(() => editor().add("Cumin", "everyday"));
    await tap(() => client.refetchQueries());
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    await act(async () => releaseTicks());
    await settle();
    expect(stored()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    expect(shown()).toEqual(stored());
  });

  it("keeps an Undo made before the save answers", async () => {
    const { editor, shown } = await setup();
    const releaseSaves = mockServer.current.holdAnswers("arrange");
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    await undo();
    await tap(() => client.refetchQueries());
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    await act(async () => releaseSaves());
    await settle();
    expect(stored()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
    expect(shown()).toEqual(stored());
  });

  it("never goes back to the revision from before the save", async () => {
    const { editor, shown } = await setup();
    await tap(() => {
      editor().change(addNamed("g1", "Baking"), "Added Baking");
      void client.refetchQueries();
    });
    await settle();
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    expect(stored()).toEqual(["Everyday spices: Paprika", "Dried herbs: Thyme", "Baking: "]);
    expect(shown()).toEqual(stored());
    expect(showToast.mock.calls.filter(([t]) => t.type === "error")).toEqual([]);
  });
});

describe("Undo", () => {
  it("brings back the earlier list and keeps ticks made since", async () => {
    const { editor, shown } = await setup();
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    await tap(() => editor().setOnHand("paprika", true));
    await undo();
    await settle();
    expect(shown()?.[0]).toBe("Everyday spices: ✓Cumin, ✓Paprika");
    expect(stored()).toEqual(shown());
  });

  it("works while the change is still being saved", async () => {
    const { editor } = await setup();
    const release = mockServer.current.hold();
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    await undo();
    await act(async () => release());
    await settle();
    expect(stored()?.[0]).toBe("Everyday spices: ✓Cumin, Paprika");
  });

  it("leaves another phone's later change alone", async () => {
    const { editor, shown } = await setup();
    await tap(() => editor().change(remove("cumin"), "Removed Cumin"));
    await settle();
    mockServer.current.changeElsewhere((list) => [list[0], { ...list[1], name: "Herbs" }]);
    await tap(() => client.refetchQueries());
    await settle();
    await undo();
    await settle();
    expect(shown()).toEqual(["Everyday spices: Paprika", "Herbs: Thyme"]);
    expect(lastToast()).toEqual(CHANGED);
  });
});

describe("adding by name", () => {
  it("adds a new item to the group, ticked", async () => {
    const { editor, shown } = await setup();
    let added: unknown;
    await tap(() => (added = editor().add("grandma's rub", "herbs")));
    expect(added).toEqual({ ok: true, basicId: "new-1", groupId: "herbs" });
    expect(shown()?.[1]).toBe("Dried herbs: Thyme, ✓Grandma's rub");
    await settle();
    expect(stored()).toEqual(shown());
    expect(lastToast()).toMatchObject({ type: "undo", text1: "Added Grandma's rub to Dried herbs" });
  });

  it("ticks an item another group lists, and Undo unticks it", async () => {
    const { editor, shown } = await setup();
    let added: unknown;
    await tap(() => (added = editor().add("thyme", "everyday")));
    expect(added).toEqual({ ok: true, basicId: "thyme", groupId: "herbs" });
    expect(shown()).toEqual(["Everyday spices: ✓Cumin, Paprika", "Dried herbs: ✓Thyme"]);
    await undo();
    await settle();
    expect(allBasics(mockServer.current.stored()).map((b) => b.onHand)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("only says where it is when it is already ticked", async () => {
    const { editor } = await setup();
    await tap(() => editor().add("CUMIN", "herbs"));
    await settle();
    expect(lastToast()).toEqual({ type: "info", text1: "Cumin is already in Everyday spices" });
    expect(mockServer.current.writes).toEqual([]);
  });

  it("refuses a blank name", async () => {
    const { editor } = await setup();
    let added: unknown;
    await tap(() => (added = editor().add("  ", "herbs")));
    expect(added).toEqual({ ok: false, refusal: "invalid-name" });
  });
});
