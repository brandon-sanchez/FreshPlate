import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth";

const mockRouter = { back: jest.fn() };
const mockRpc = jest.fn();
const mockScreenOptions = jest.fn();

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("expo-router", () => ({
  Redirect: () => null,
  Stack: {
    Screen: ({ options }: { options: unknown }) => {
      mockScreenOptions(options);
      return null;
    },
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ cookEventId: "event-1" }),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));

import WhoAteScreen from "@/app/who-ate";

function renderSheet() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false, gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <QueryClientProvider client={client}>
        <WhoAteScreen />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRpc.mockResolvedValue({ data: {}, error: null });
  useAuthStore.setState({ user: { id: "u1" } as never, householdId: "h1" });
});

it("starts with the cook at one serving and no guests", () => {
  renderSheet();

  expect(screen.getByRole("header", { name: "Who ate?" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "You, 1 serving" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Guests, 0 servings" })).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
});

it("can't be dragged closed while a save is in flight", async () => {
  mockRpc.mockReturnValue(new Promise(() => {}));
  renderSheet();
  expect(mockScreenOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });

  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(mockScreenOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
});

it("saves typed and stepped servings for the cook event", async () => {
  renderSheet();

  fireEvent.press(screen.getByRole("button", { name: "You, 1 serving" }));
  fireEvent.changeText(screen.getByLabelText("You servings"), "0,75");
  fireEvent(screen.getByLabelText("You servings"), "blur");
  fireEvent.press(screen.getByRole("button", { name: "More servings for Guests" }));
  fireEvent.press(screen.getByRole("button", { name: "More servings for Guests" }));
  expect(screen.getByRole("button", { name: "You, 0.75 servings" })).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(mockRpc).toHaveBeenCalledWith("set_cook_eaters", {
    p_cook_event_id: "event-1",
    p_members: [{ user_id: "u1", servings: 0.75 }],
    p_guest_servings: 1,
  });
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

it("opens a typed amount empty, so typing replaces it and leaving it keeps it", async () => {
  renderSheet();

  fireEvent.press(screen.getByRole("button", { name: "You, 1 serving" }));
  const field = screen.getByLabelText("You servings");
  expect(field.props.value).toBe("");
  expect(field.props.placeholder).toBe("1");
  fireEvent(field, "blur");

  expect(screen.getByRole("button", { name: "You, 1 serving" })).toBeTruthy();
});

it("snaps a typed amount outside 0.01 to 99 to the nearest edge", async () => {
  renderSheet();

  fireEvent.press(screen.getByRole("button", { name: "You, 1 serving" }));
  fireEvent.changeText(screen.getByLabelText("You servings"), "0");
  fireEvent(screen.getByLabelText("You servings"), "blur");
  expect(screen.getByRole("button", { name: "You, 0.01 servings" })).toBeTruthy();

  fireEvent.press(screen.getByRole("button", { name: "Guests, 0 servings" }));
  fireEvent.changeText(screen.getByLabelText("Guests servings"), "150");
  fireEvent(screen.getByLabelText("Guests servings"), "blur");
  expect(screen.getByRole("button", { name: "Guests, 99 servings" })).toBeTruthy();
});

it("saves no guests after 0 is typed over a guest amount", async () => {
  renderSheet();

  fireEvent.press(screen.getByRole("button", { name: "More servings for Guests" }));
  fireEvent.press(screen.getByRole("button", { name: "Guests, 0.5 servings" }));
  fireEvent.changeText(screen.getByLabelText("Guests servings"), "0");
  fireEvent(screen.getByLabelText("Guests servings"), "blur");
  expect(screen.getByRole("button", { name: "Guests, 0 servings" })).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(mockRpc).toHaveBeenCalledWith("set_cook_eaters", {
    p_cook_event_id: "event-1",
    p_members: [{ user_id: "u1", servings: 1 }],
    p_guest_servings: 0,
  });
});

it("sends one save when Save is tapped twice in one frame", async () => {
  let finish: (value: unknown) => void = () => {};
  mockRpc.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  renderSheet();

  const save = screen.getByRole("button", { name: "Save" });
  fireEvent.press(save);
  fireEvent.press(save);
  await act(async () => finish({ data: {}, error: null, status: 200 }));

  expect(mockRpc).toHaveBeenCalledTimes(1);
});

it("blames the connection when a save never reaches the server", async () => {
  mockRpc.mockResolvedValue({
    data: null,
    error: { message: "TypeError: Network request failed", code: "" },
    status: 0,
  });
  renderSheet();

  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(await screen.findByText("Couldn't save. Check your connection and try again.")).toBeTruthy();
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it("doesn't blame the connection when the database refuses a save", async () => {
  mockRpc.mockResolvedValue({
    data: null,
    error: { message: "permission denied", code: "42501" },
    status: 403,
  });
  renderSheet();

  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
  });

  expect(await screen.findByText("Couldn't save who ate.")).toBeTruthy();
  expect(screen.queryByText(/Check your connection/)).toBeNull();
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it("can't save when nobody ate", async () => {
  renderSheet();

  fireEvent.press(screen.getByRole("button", { name: "Fewer servings for You" }));
  fireEvent.press(screen.getByRole("button", { name: "Fewer servings for You" }));

  expect(screen.getByRole("button", { name: "Save" }).props.accessibilityState).toMatchObject({
    disabled: true,
  });
});
