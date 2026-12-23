import React from "react";
import { DeviceEventEmitter, FlatList, Modal, ScrollView } from "react-native";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { fakeKitchenBasics } from "@/test-utils/fakeKitchenBasics";
import type { KitchenBasicsList } from "@/lib/kitchen-basics";
import Toast from "@/lib/toast";

const mockServer: { current: ReturnType<typeof fakeKitchenBasics> } = { current: null as never };
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => mockServer.current.supabase.from(table),
    rpc: (name: string, args: never) => mockServer.current.supabase.rpc(name, args),
  },
}));
let mockNextId = 1;
jest.mock("expo-crypto", () => ({ randomUUID: () => `new-${mockNextId++}` }));
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (state: { householdId: string }) => unknown) =>
    selector({ householdId: "household-1" }),
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
const mockStock = { data: undefined as { name: string }[] | undefined };
jest.mock("@/hooks/useFoodStock", () => ({ useFoodStock: () => mockStock }));
const mockFetchImage = jest.fn();
jest.mock("@/lib/image-api", () => ({
  fetchKitchenBasicImage: (id: string) => mockFetchImage(id),
}));
jest.mock("expo-router", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Stack: {
      Screen: ({ options }: { options: { headerRight?: () => React.ReactNode } }) => (
        <View testID="header">{options.headerRight?.()}</View>
      ),
    },
  };
});

import SpicesScreen from "@/app/spices";
import { ToastHost } from "@/components/toastConfig";

const LIST: KitchenBasicsList = [
  {
    id: "everyday",
    name: "Everyday spices",
    basics: [
      { id: "cumin", name: "Cumin", onHand: true },
      { id: "flakes", name: "Red pepper flakes", onHand: false },
    ],
  },
  {
    id: "herbs",
    name: "Dried herbs",
    basics: [
      { id: "oregano", name: "Oregano", onHand: true },
      { id: "thyme", name: "Thyme", onHand: false },
    ],
  },
];
const PENDING = { status: "pending", image_key: "k", url: null, expires_at: null, reason: null };

let client: QueryClient;

function renderScreen() {
  render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, right: 0, bottom: 34, left: 0 },
        }}
      >
        <SpicesScreen />
        <ToastHost bottomInset={0} />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
}

async function openScreen(list: KitchenBasicsList = LIST, limits?: { maxOnHand: number }) {
  mockServer.current = fakeKitchenBasics(list, limits);
  renderScreen();
  await settle();
}

const row = (name: string) => screen.getByRole("checkbox", { name });
const isTicked = (name: string) => row(name).props.accessibilityState.checked as boolean;
const saved = () =>
  mockServer.current.stored().map((g) => `${g.name}: ${g.basics.map((b) => b.name).join(", ")}`);
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const isDisabled = (name: string) =>
  screen.getByRole("button", { name }).props.accessibilityState.disabled as boolean;

function showOnScreen(...ids: string[]) {
  const pictures = screen.UNSAFE_getByType(FlatList);
  const items = pictures.props.data as { id: string }[];
  act(() =>
    pictures.props.onViewableItemsChanged({
      viewableItems: items
        .filter((item) => ids.includes(item.id))
        .map((item, index) => ({ item, index, key: item.id, isViewable: true })),
      changed: [],
    }),
  );
}

beforeEach(() => {
  notifyManager.setScheduler((run) => run());
  notifyManager.setNotifyFunction((run) => act(run));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  mockStock.data = undefined;
  mockFetchImage.mockReset().mockResolvedValue(PENDING);
  act(() => Toast.hide());
});
afterEach(() => client.clear());

describe("the list", () => {
  it("opens one group and folds the others", async () => {
    await openScreen();

    expect(isTicked("Oregano")).toBe(true);
    expect(isTicked("Thyme")).toBe(false);
    expect(screen.queryByRole("checkbox", { name: "Cumin" })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Everyday spices, 1 ticked" }));
    fireEvent.press(screen.getByRole("button", { name: "Dried herbs, 1 ticked" }));

    expect(isTicked("Cumin")).toBe(true);
    expect(screen.queryByRole("checkbox", { name: "Oregano" })).toBeNull();
  });

  it("ticks an item at once and saves it", async () => {
    await openScreen();

    fireEvent.press(row("Thyme"));

    expect(isTicked("Thyme")).toBe(true);
    expect(screen.getByRole("button", { name: "Dried herbs, 2 ticked" })).toBeTruthy();
    await settle();
    expect(mockServer.current.writes).toEqual(["tick thyme"]);
  });

  it("says when cooking deducts a ticked item", async () => {
    mockStock.data = [{ name: "oregano" }, { name: "Thyme" }];
    await openScreen();

    expect(row("Oregano, In your kitchen too, so cooking deducts it")).toBeTruthy();
    expect(row("Thyme")).toBeTruthy();
  });

  it("shows a skeleton, then an error that can be retried", async () => {
    mockServer.current = fakeKitchenBasics(LIST);
    mockServer.current.failNext("offline");
    const release = mockServer.current.hold();
    renderScreen();
    expect(screen.getByLabelText("Loading your spices")).toBeTruthy();
    release();

    await settle();
    expect(screen.getByText("Couldn't load your spices")).toBeTruthy();
    expect(screen.queryByLabelText("Add a spice")).toBeNull();
    fireEvent.press(screen.getByText("Try again"));

    await settle();
    expect(row("Oregano")).toBeTruthy();
  });
});

describe("the pictures", () => {
  const names = () => screen.getByLabelText(/^What you have/).props.accessibilityLabel as string;

  it("leads with what was just ticked", async () => {
    await openScreen();
    expect(names()).toBe("What you have: Oregano, Cumin");

    fireEvent.press(row("Thyme"));

    expect(names()).toBe("What you have: Thyme, Oregano, Cumin");
    await settle();
  });

  it("makes room under a picture for the widest word of its name", async () => {
    await openScreen([
      {
        id: "sauces",
        name: "Sauces",
        basics: [
          { id: "one", name: "Worcestershire", onHand: true },
          { id: "two", name: "Worcestershire sauce", onHand: true },
        ],
      },
    ]);
    const label = (id: string) => within(screen.getByTestId(`spice-name-${id}`));
    const hidden = { includeHiddenElements: true };

    expect(label("one").getByText("Worcestershire").props.numberOfLines).toBe(1);
    expect(label("two").getByText("Worcestershire sauce").props.numberOfLines).toBe(2);
    expect(label("two").getByText("Worcestershire\nsauce", { ...hidden, normalizer: String })).toBeTruthy();
  });

  it("asks for a picture only once it is on screen", async () => {
    await openScreen();
    expect(mockFetchImage).not.toHaveBeenCalled();

    showOnScreen("oregano");
    await settle();

    expect(mockFetchImage.mock.calls).toEqual([["oregano"]]);
  });

  it("asks for nothing while the row is scrolled away", async () => {
    await openScreen();
    const scroll = screen.UNSAFE_getAllByType(ScrollView)[0];
    const scrollTo = (y: number) =>
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });

    scrollTo(500);
    showOnScreen("oregano");
    await settle();
    expect(mockFetchImage).not.toHaveBeenCalled();

    scrollTo(-1);
    await settle();
    expect(mockFetchImage).toHaveBeenCalledWith("oregano");
  });

  it("asks only for what is on screen after ticking while the row is away", async () => {
    await openScreen([
      { id: "herbs", name: "Dried herbs", basics: ["Dill", "Mint", "Sage"].map((name) => ({ id: name, name, onHand: false })) },
      { id: "other", name: "Other", basics: [{ id: "Salt", name: "Salt", onHand: true }] },
    ]);
    const scroll = screen.UNSAFE_getAllByType(ScrollView)[0];
    const scrollTo = (y: number) =>
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y } } });

    scrollTo(500);
    for (const name of ["Dill", "Mint", "Sage"]) {
      fireEvent.press(row(name));
      showOnScreen(name);
      await settle();
    }
    scrollTo(-1);
    await settle();

    expect(mockFetchImage.mock.calls).toEqual([["Sage"]]);
  });

  it("never asks for an item whose tick is refused", async () => {
    await openScreen(LIST, { maxOnHand: 2 });
    const release = mockServer.current.hold();

    fireEvent.press(row("Thyme"));
    showOnScreen("thyme");
    await settle();
    release();
    await settle();

    expect(isTicked("Thyme")).toBe(false);
    expect(mockFetchImage).not.toHaveBeenCalled();
  });

  it("asks for a ticked item once the tick is saved", async () => {
    await openScreen();
    const release = mockServer.current.hold();

    fireEvent.press(row("Thyme"));
    showOnScreen("thyme");
    await settle();
    expect(mockFetchImage).not.toHaveBeenCalled();

    release();
    await settle();
    expect(mockFetchImage.mock.calls).toEqual([["thyme"]]);
  });

  it("waits for a new item to be saved before asking", async () => {
    await openScreen();
    const release = mockServer.current.hold();
    fireEvent.changeText(screen.getByLabelText("Add to Dried herbs"), "Sage");
    fireEvent(screen.getByLabelText("Add to Dried herbs"), "submitEditing");
    const id = `new-${mockNextId - 1}`;

    showOnScreen(id);
    await settle();
    expect(mockFetchImage).not.toHaveBeenCalled();

    release();
    await settle();
    expect(mockFetchImage).toHaveBeenCalledWith(id);
  });

  it("shows no row when nothing is ticked", async () => {
    await openScreen([{ id: "g", name: "Herbs", basics: [{ id: "a", name: "Thyme", onHand: false }] }]);

    expect(screen.queryByLabelText(/^What you have/)).toBeNull();
    expect(row("Thyme")).toBeTruthy();
  });
});

describe("adding inside a group", () => {
  const field = () => screen.getByLabelText("Add to Dried herbs");

  it("adds a ticked item at the end, clears the box and offers Undo", async () => {
    await openScreen();

    fireEvent.changeText(field(), " grandma's   rub ");
    fireEvent.press(screen.getByRole("button", { name: "Add" }));

    expect(isTicked("Grandma's rub")).toBe(true);
    expect(field().props.value).toBe("");
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    expect(screen.getByText("Added Grandma's rub to Dried herbs")).toBeTruthy();
    await settle();
    expect(saved()[1]).toBe("Dried herbs: Oregano, Thyme, Grandma's rub");

    fireEvent.press(screen.getByRole("button", { name: "Undo" }));

    expect(screen.queryByRole("checkbox", { name: "Grandma's rub" })).toBeNull();
    await settle();
    expect(saved()[1]).toBe("Dried herbs: Oregano, Thyme");
  });

  it("suggests other names, typos and items from other groups", async () => {
    await openScreen();

    fireEvent.changeText(field(), "chili flakes");
    expect(screen.getByText("Also called chili flakes")).toBeTruthy();
    fireEvent.changeText(field(), "cummin");
    expect(screen.getByText("Did you mean this one?")).toBeTruthy();
    fireEvent.changeText(field(), "red pep");

    fireEvent.press(screen.getByRole("button", { name: "Red pepper flakes, In Everyday spices" }));

    expect(isTicked("Red pepper flakes")).toBe(true);
    expect(screen.getByText("Added Red pepper flakes to Everyday spices")).toBeTruthy();
    await settle();
    expect(mockServer.current.writes).toEqual(["tick flakes"]);
  });

  it("only says where an item is when it is already ticked", async () => {
    await openScreen();

    fireEvent.changeText(field(), "cumin");
    fireEvent(field(), "submitEditing");

    expect(screen.getByText("Cumin is already in Everyday spices")).toBeTruthy();
    expect(isTicked("Cumin")).toBe(true);
    await settle();
    expect(mockServer.current.writes).toEqual([]);
  });

  it("explains a full list", async () => {
    const full = Array.from({ length: 200 }, (_, i) => ({
      id: `b${i}`,
      name: `Blend ${i}`,
      onHand: false,
    }));
    await openScreen([{ id: "herbs", name: "Dried herbs", basics: full }]);

    fireEvent.changeText(field(), "Sage");
    fireEvent(field(), "submitEditing");

    expect(screen.getByText("Your list is full")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Sage" })).toBeNull();
  });

  it("scrolls the box and its suggestions above the keyboard", async () => {
    await openScreen();
    const scroll = screen.UNSAFE_getAllByType(ScrollView)[0].instance as ScrollView;
    jest
      .mocked(scroll.getNativeScrollRef)
      .mockReturnValue({ measureInWindow: (done: (x: number, y: number) => void) => done(0, 100) } as never);
    const scrollToKeyboard = jest.mocked(scroll.scrollResponderScrollNativeHandleToKeyboard);
    const keyboard = () =>
      act(() => {
        DeviceEventEmitter.emit("keyboardDidShow", {
          duration: 250,
          easing: "keyboard",
          endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 },
        });
      });

    keyboard();
    expect(scrollToKeyboard).not.toHaveBeenCalled();
    fireEvent(field(), "focus");
    keyboard();

    expect(scrollToKeyboard).toHaveBeenCalledWith(expect.anything(), 112, true);
  });
});

describe("adding from the plus", () => {
  const field = () => screen.getByLabelText("Name");
  const open = () => fireEvent.press(screen.getByRole("button", { name: "Add a spice" }));
  const chosen = () =>
    screen.getAllByRole("radio").find((r) => r.props.accessibilityState.checked)?.props
      .accessibilityLabel;

  it("picks the likely group and lets the person change it", async () => {
    await openScreen();
    open();
    expect(isDisabled("Add")).toBe(true);

    fireEvent.changeText(field(), "Sage");
    expect(chosen()).toBe("Dried herbs");
    fireEvent.press(screen.getByRole("radio", { name: "Everyday spices" }));
    fireEvent.press(screen.getByRole("button", { name: "Add to Everyday spices" }));

    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(isTicked("Sage")).toBe(true);
    await settle();
    expect(saved()[0]).toBe("Everyday spices: Cumin, Red pepper flakes, Sage");
  });

  it("ticks a listed name where it is", async () => {
    await openScreen();
    open();

    fireEvent.changeText(field(), "thyme");
    expect(screen.getByText("Thyme is in Dried herbs.")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Tick Thyme" }));

    expect(isTicked("Thyme")).toBe(true);
    await settle();
    expect(mockServer.current.writes).toEqual(["tick thyme"]);
  });

  it("can't add what is already ticked", async () => {
    await openScreen();
    open();

    fireEvent.changeText(field(), "cumin");

    expect(isDisabled("Already on your list")).toBe(true);
  });

  it("offers the item behind a typo", async () => {
    await openScreen();
    open();

    fireEvent.changeText(field(), "orgeano");
    expect(screen.getByText("Did you mean")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Oregano, In Dried herbs" }));

    expect(screen.getByText("Oregano is already in Dried herbs")).toBeTruthy();
    await settle();
  });

  it("starts with a group when there are none", async () => {
    await openScreen([]);
    expect(screen.getByText("No groups yet")).toBeTruthy();
    open();

    const name = screen.getByLabelText("Group name");
    expect(isDisabled("Add group")).toBe(true);
    fireEvent.changeText(name, "Baking");
    fireEvent.press(screen.getByRole("button", { name: "Add group" }));

    expect(screen.getByLabelText("Add to Baking")).toBeTruthy();
    expect(within(screen.getByTestId("toast")).getByText("Added Baking")).toBeTruthy();
    await settle();
    expect(saved()).toEqual(["Baking: "]);
  });
});

describe("editing groups", () => {
  const HEADER = 60;
  const ROW = 50;
  const GAP = 10;
  const button = (name: string) => screen.getByRole("button", { name });
  const toastText = (text: string) => within(screen.getByTestId("toast")).getByText(text);
  const groupHandle = 30;
  const itemHandle = 60;

  const openSheet = () =>
    within(screen.UNSAFE_getAllByType(Modal).find((modal) => modal.props.visible)!);

  async function changeElsewhere(change: (list: KitchenBasicsList) => KitchenBasicsList) {
    mockServer.current.changeElsewhere(change);
    await act(async () => void client.invalidateQueries());
    await settle();
  }

  async function edit(list: KitchenBasicsList = LIST, ...openGroups: string[]) {
    await openScreen(list);
    fireEvent.press(button("Edit groups"));
    openGroups.forEach((name) => fireEvent.press(button(`Show items in ${name}`)));
    for (const group of list) {
      layOut(group.name, HEADER);
      if (openGroups.includes(group.name)) group.basics.forEach((b) => layOut(b.name, ROW));
    }
  }

  function layOut(name: string, height: number) {
    fireEvent(screen.getByLabelText(`Move ${name}`), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
    });
  }

  async function drag(x: number, from: number, ...to: number[]) {
    const drop = await dragAndHold(x, from, ...to);
    await drop?.();
    return drop !== null;
  }

  async function dragAndHold(x: number, from: number, ...to: number[]) {
    const manager = { begin: jest.fn(), activate: jest.fn(), fail: jest.fn(), end: jest.fn() };
    const touch = { id: 0, x, y: from, absoluteX: x, absoluteY: from };
    const handlers = () =>
      (getByGestureTestId("spice-drag") as unknown as { handlers: Record<string, Function> })
        .handlers;
    await act(async () => handlers().onTouchesDown({ allTouches: [touch] }, manager));
    if (manager.fail.mock.calls.length > 0) return null;
    for (const y of to) await act(async () => handlers().onUpdate({ y }));
    return async () => {
      await act(async () => handlers().onFinalize({}, true));
      await settle();
    };
  }

  it("lists every group closed, with a count, and goes back on Done", async () => {
    await edit();

    expect(button("Everyday spices, 2 items")).toBeTruthy();
    expect(screen.queryByText("Cumin")).toBeNull();

    fireEvent.press(button("Done"));
    expect(isTicked("Oregano")).toBe(true);
  });

  it("keeps Undo for its five seconds after Done", async () => {
    await edit();
    await drag(groupHandle, 20, 60, 100);

    fireEvent.press(button("Done"));
    expect(screen.getByTestId("toast").props.pointerEvents).toBe("box-none");
    fireEvent.press(button("Undo"));

    await settle();
    expect(saved()[0]).toBe("Everyday spices: Cumin, Red pepper flakes");
  });

  it("moves a dragged group past its neighbor and offers Undo", async () => {
    await edit();

    await drag(groupHandle, 20, 60, 100);

    expect(toastText("Moved Everyday spices")).toBeTruthy();
    expect(saved()).toEqual([
      "Dried herbs: Oregano, Thyme",
      "Everyday spices: Cumin, Red pepper flakes",
    ]);

    fireEvent.press(screen.getByText("Undo"));
    await settle();
    expect(saved()[0]).toBe("Everyday spices: Cumin, Red pepper flakes");
  });

  it("closes every group when one is lifted", async () => {
    await edit(LIST, "Dried herbs");
    expect(screen.getByText("Oregano")).toBeTruthy();

    await drag(groupHandle, 20, 21);

    expect(screen.queryByText("Oregano")).toBeNull();
    expect(mockServer.current.writes).toEqual([]);
  });

  it("drops a dragged item between the items of another open group", async () => {
    await edit(LIST, "Everyday spices", "Dried herbs");
    const secondHerb = HEADER + 2 * ROW + GAP + HEADER + ROW;

    await drag(itemHandle, HEADER + 20, secondHerb);

    expect(toastText("Cumin is in Dried herbs")).toBeTruthy();
    expect(saved()).toEqual([
      "Everyday spices: Red pepper flakes",
      "Dried herbs: Oregano, Cumin, Thyme",
    ]);
  });

  it("says an item moved when it is dragged within its group", async () => {
    await edit(LIST, "Everyday spices");

    await drag(itemHandle, HEADER + 20, HEADER + ROW + 40);

    expect(toastText("Moved Cumin")).toBeTruthy();
    expect(saved()[0]).toBe("Everyday spices: Red pepper flakes, Cumin");
  });

  it("drops a dragged item at the end of a closed group", async () => {
    await edit(LIST, "Dried herbs");
    const firstHerb = HEADER + GAP + HEADER + 20;

    await drag(itemHandle, firstHerb, 30);

    expect(toastText("Oregano is in Everyday spices")).toBeTruthy();
    expect(saved()[0]).toBe("Everyday spices: Cumin, Red pepper flakes, Oregano");
  });

  it("keeps an item's place while it is held over a closed group", async () => {
    await edit(LIST, "Dried herbs");
    const firstHerb = HEADER + GAP + HEADER + 20;

    const drop = await dragAndHold(itemHandle, firstHerb, 30);

    expect(button("Dried herbs, 2 items")).toBeTruthy();
    expect(button("Everyday spices, 2 items")).toBeTruthy();
    await drop!();
    expect(button("Everyday spices, 3 items")).toBeTruthy();
  });

  it("starts a drag only from a handle", async () => {
    await edit();

    expect(await drag(150, 20, 100)).toBe(false);
    expect(mockServer.current.writes).toEqual([]);
  });

  it("moves rows with screen reader actions, opening the group an item enters", async () => {
    await edit(LIST, "Everyday spices");
    const stepWith = (name: string, actionName: string) =>
      fireEvent(screen.getByLabelText(`Move ${name}`), "accessibilityAction", {
        nativeEvent: { actionName },
      });

    stepWith("Red pepper flakes", "down");
    expect(screen.getByText("Oregano")).toBeTruthy();
    stepWith("Dried herbs", "up");
    await settle();

    expect(saved()).toEqual([
      "Dried herbs: Red pepper flakes, Oregano, Thyme",
      "Everyday spices: Cumin",
    ]);
  });

  it("renames a group and refuses a name in use", async () => {
    await edit();
    fireEvent.press(button("Dried herbs, 2 items"));
    const name = screen.getByLabelText("Group name");

    fireEvent.changeText(name, "everyday spices");
    expect(screen.getByText("You already have a group with that name.")).toBeTruthy();
    expect(isDisabled("Save")).toBe(true);

    fireEvent.changeText(name, "Herbs");
    fireEvent.press(button("Save"));

    expect(toastText("Saved")).toBeTruthy();
    await settle();
    expect(saved()[1]).toBe("Herbs: Oregano, Thyme");
  });

  it("moves a group from its sheet and keeps the typed name", async () => {
    await edit();
    fireEvent.press(button("Dried herbs, 2 items"));
    expect(isDisabled("Move down")).toBe(true);

    fireEvent.changeText(screen.getByLabelText("Group name"), "Herbs");
    fireEvent.press(button("Move up"));

    expect(isDisabled("Move up")).toBe(true);
    expect(screen.getByLabelText("Group name").props.value).toBe("Herbs");
    await settle();
    expect(saved()[0]).toBe("Dried herbs: Oregano, Thyme");

    fireEvent.press(openSheet().getByRole("button", { name: "Undo" }));
    await settle();
    expect(saved()[0]).toBe("Everyday spices: Cumin, Red pepper flakes");
  });

  it("asks about items a group gained while its sheet was open", async () => {
    await edit([...LIST, { id: "baking", name: "Baking", basics: [] }]);
    fireEvent.press(button("Baking, 0 items"));
    await changeElsewhere((list) =>
      list.map((g) =>
        g.id === "baking" ? { ...g, basics: [{ id: "vanilla", name: "Vanilla", onHand: true }] } : g,
      ),
    );

    fireEvent.press(button("Remove group"));

    expect(screen.getByText("What should happen to its 1 item?")).toBeTruthy();
    await settle();
    expect(saved()[2]).toBe("Baking: Vanilla");
  });

  it("keeps a group whose new items the app learns of only while removing it", async () => {
    await edit([...LIST, { id: "baking", name: "Baking", basics: [] }]);
    mockServer.current.changeElsewhere((list) =>
      list.map((g) =>
        g.id === "baking" ? { ...g, basics: [{ id: "vanilla", name: "Vanilla", onHand: true }] } : g,
      ),
    );
    const release = mockServer.current.hold();
    await drag(groupHandle, 20, 60, 100);
    fireEvent.press(button("Baking, 0 items"));
    fireEvent.press(button("Remove group"));
    release();
    await settle();

    expect(saved()[2]).toBe("Baking: Vanilla");
    expect(toastText("Your list changed on another phone")).toBeTruthy();
  });

  it("says when the group being edited is gone", async () => {
    await edit();
    fireEvent.press(button("Dried herbs, 2 items"));
    await changeElsewhere((list) => [list[0]]);

    expect(screen.getByText("This group isn't on your list anymore.")).toBeTruthy();
    expect(["Move up", "Move down", "Remove group", "Save"].map(isDisabled)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("says when the group picked for an item is gone, and keeps the item where it is", async () => {
    await edit(LIST, "Everyday spices");
    fireEvent.press(button("Cumin"));
    fireEvent.changeText(screen.getByLabelText("Name"), "Ground cumin");
    fireEvent.press(screen.getByRole("radio", { name: "Dried herbs" }));
    await changeElsewhere((list) => [list[0]]);

    expect(screen.getByText("The group you picked was removed. Choose another.")).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: "Everyday spices" }).props.accessibilityState.checked,
    ).toBe(true);

    fireEvent.press(button("Save"));
    await settle();
    expect(saved()).toEqual(["Everyday spices: Ground cumin, Red pepper flakes"]);
  });

  it("says when the item being edited is gone", async () => {
    await edit(LIST, "Everyday spices");
    fireEvent.press(button("Cumin"));
    await changeElsewhere((list) => [{ ...list[0], basics: [] }, list[1]]);

    expect(screen.getByText("This item isn't on your list anymore.")).toBeTruthy();
    expect(["Remove from my list", "Save"].map(isDisabled)).toEqual([true, true]);
  });

  it.each([
    [
      "Keep them in Other",
      "Removed Dried herbs. Items are in Other",
      ["Everyday spices: Cumin, Red pepper flakes", "Other: Oregano, Thyme"],
    ],
    [
      "Remove them too",
      "Removed Dried herbs and its items",
      ["Everyday spices: Cumin, Red pepper flakes"],
    ],
  ])("asks about a removed group's items: %s", async (choice, toast, after) => {
    await edit();
    fireEvent.press(button("Dried herbs, 2 items"));
    fireEvent.press(button("Remove group"));
    expect(screen.getByText("What should happen to its 2 items?")).toBeTruthy();

    fireEvent.press(button(choice));

    expect(toastText(toast)).toBeTruthy();
    await settle();
    expect(saved()).toEqual(after);
  });

  it("removes an empty group at once, and still offers to add one when none are left", async () => {
    await edit([{ id: "baking", name: "Baking", basics: [] }]);
    fireEvent.press(button("Baking, 0 items"));

    fireEvent.press(button("Remove group"));

    expect(toastText("Removed Baking")).toBeTruthy();
    expect(button("Add a group")).toBeTruthy();
    await settle();
    expect(saved()).toEqual([]);
  });

  it("renames an item and moves it to the end of another group in one save", async () => {
    await edit(LIST, "Everyday spices");
    fireEvent.press(button("Cumin"));

    fireEvent.changeText(screen.getByLabelText("Name"), "thyme");
    expect(screen.getByText("Thyme is already in Dried herbs.")).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText("Name"), "Ground cumin");
    fireEvent.press(screen.getByRole("radio", { name: "Dried herbs" }));
    fireEvent.press(button("Save"));

    expect(toastText("Saved")).toBeTruthy();
    await settle();
    expect(saved()).toEqual([
      "Everyday spices: Red pepper flakes",
      "Dried herbs: Oregano, Thyme, Ground cumin",
    ]);
    expect(mockServer.current.writes).toHaveLength(1);
  });

  it("leaves a renamed item where another phone moved it", async () => {
    await edit(LIST, "Everyday spices");
    const release = mockServer.current.hold();
    mockServer.current.changeElsewhere(([spices, herbs]) => [
      { ...spices, basics: spices.basics.filter((b) => b.id !== "cumin") },
      { ...herbs, basics: [...herbs.basics, spices.basics[0]] },
    ]);
    const rename = async (from: string, to: string) => {
      fireEvent.press(button(from));
      fireEvent.changeText(screen.getByLabelText("Name"), to);
      fireEvent.press(button("Save"));
      await settle();
    };
    await rename("Red pepper flakes", "Chili flakes");
    await rename("Cumin", "Ground cumin");

    await act(async () => release());
    await settle();

    expect(saved()).toEqual([
      "Everyday spices: Red pepper flakes",
      "Dried herbs: Oregano, Thyme, Ground cumin",
    ]);
  });

  it("moves an item from its sheet, into the next group at the end of its own", async () => {
    await edit(LIST, "Everyday spices");
    fireEvent.press(button("Cumin"));
    expect(isDisabled("Move up")).toBe(true);
    fireEvent.changeText(screen.getByLabelText("Name"), "Ground cumin");

    const toast = () => within(openSheet().getByTestId("toast"));
    fireEvent.press(button("Move down"));
    expect(toast().getByText("Moved Cumin")).toBeTruthy();
    await settle();
    expect(saved()[0]).toBe("Everyday spices: Red pepper flakes, Cumin");

    fireEvent.press(button("Move up"));
    expect(toast().getByText("Moved Cumin")).toBeTruthy();
    fireEvent.press(button("Move down"));
    fireEvent.press(button("Move down"));
    expect(toast().getByText("Cumin is in Dried herbs")).toBeTruthy();
    await settle();
    expect(saved()).toEqual([
      "Everyday spices: Red pepper flakes",
      "Dried herbs: Cumin, Oregano, Thyme",
    ]);
    expect(screen.getByRole("radio", { name: "Dried herbs" }).props.accessibilityState.checked).toBe(
      true,
    );
    expect(screen.getByLabelText("Name").props.value).toBe("Ground cumin");

    fireEvent.press(openSheet().getByRole("button", { name: "Undo" }));
    await settle();
    expect(saved()[0]).toBe("Everyday spices: Red pepper flakes, Cumin");
  });

  it("removes an item", async () => {
    await edit(LIST, "Everyday spices");
    fireEvent.press(button("Cumin"));

    fireEvent.press(button("Remove from my list"));

    expect(toastText("Removed Cumin")).toBeTruthy();
    await settle();
    expect(saved()[0]).toBe("Everyday spices: Red pepper flakes");
  });

  it("adds a group and opens it", async () => {
    await edit();
    fireEvent.press(button("Add a group"));
    fireEvent.changeText(screen.getByLabelText("Group name"), "Baking");
    fireEvent.press(button("Add group"));

    expect(toastText("Added Baking")).toBeTruthy();
    expect(button("Show items in Baking").props.accessibilityState.expanded).toBe(true);
    await settle();
  });
});
