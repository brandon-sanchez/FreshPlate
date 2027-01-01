import React from "react";
import { Alert, DeviceEventEmitter, ScrollView } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("expo-router/js-tabs", () => ({ useBottomTabBarHeight: () => 0 }));
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
const mockAuth = {
  user: null as { email?: string } | null,
  signOut: jest.fn(),
};
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: object) => unknown) => selector(mockAuth),
  firstNameFromMetadata: () => null,
}));
const mockDeleteAccount = { mutate: jest.fn(), isPending: false };
jest.mock("@/hooks/useDeleteAccount", () => ({
  useDeleteAccount: () => mockDeleteAccount,
}));
const mockProfile = { data: undefined as { display_name: string } | undefined };
jest.mock("@/hooks/useProfile", () => ({
  useProfile: () => mockProfile,
  firstNameFromProfile: (name: string | null | undefined) =>
    name?.trim().split(/\s+/)[0] ?? null,
}));
jest.mock("@/components/kitchen-basics-editor", () => {
  const { TextInput } = jest.requireActual("react-native");
  return function MockKitchenBasicsEditor({
    onInputFocus,
    onInputBlur,
  }: {
    onInputFocus?: () => void;
    onInputBlur?: () => void;
  }) {
    return (
      <TextInput
        accessibilityLabel="New kitchen basic"
        onFocus={onInputFocus}
        onBlur={onInputBlur}
      />
    );
  };
});

import { scrollViews } from "@/test-utils/scroll-views";
import ProfileScreen from "@/app/(tabs)/profile";
import { ApiError } from "@/lib/api";
import Toast from "@/lib/toast";

function renderProfile() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <ProfileScreen />
    </SafeAreaProvider>,
  );
}

describe("ProfileScreen", () => {
  beforeEach(() => {
    mockAuth.user = null;
    mockAuth.signOut.mockReset();
    mockDeleteAccount.mutate.mockReset();
    mockDeleteAccount.isPending = false;
    mockProfile.data = undefined;
  });

  it.each([
    [new TypeError("fetch failed: java.net.UnknownHostException"), "Check your connection and try again."],
    [new ApiError(503, "Try again in a minute.", null), "Try again in a minute."],
  ])("explains a failed account deletion in plain words", async (error, text2) => {
    const toast = jest.spyOn(Toast, "show").mockImplementation(() => {});
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockDeleteAccount.mutate.mockImplementation((_input, { onError }) => onError(error));
    const screen = await renderProfile();

    await fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
    await act(() =>
      alert.mock.calls[0][2]?.find((button) => button.text === "Delete account")?.onPress?.(),
    );

    expect(toast).toHaveBeenCalledWith({
      type: "error",
      text1: "Couldn't delete account",
      text2,
    });
    alert.mockRestore();
    toast.mockRestore();
  });

  it("shows the person's name and only a masked email", async () => {
    mockAuth.user = { email: "brandonsanchez5051@gmail.com" };
    mockProfile.data = { display_name: "Brandon Sanchez" };

    const screen = await renderProfile();

    expect(screen.getByText("Brandon Sanchez")).toBeTruthy();
    expect(screen.getByText("b•••@gmail.com")).toBeTruthy();
    expect(screen.queryByText(/brandonsanchez5051/)).toBeNull();
  });

  it("shows no development copy or sections that aren't built", async () => {
    const screen = await renderProfile();

    for (const text of [
      /phase/i,
      /placeholder/i,
      /coming/i,
      /for now/i,
      /taste profile/i,
      /dietary/i,
      /household/i,
      /expiration alerts/i,
    ]) {
      expect(screen.queryByText(text)).toBeNull();
    }
    expect(screen.getByText("Kitchen basics")).toBeTruthy();
  });

  it("signs out after the person confirms", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = await renderProfile();

    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    const buttons = alert.mock.calls[0][2] ?? [];
    void buttons.find((button) => button.text === "Sign out")?.onPress?.();

    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("deletes the account only after the person confirms", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = await renderProfile();

    await fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
    const [title, message, buttons = []] = alert.mock.calls[0];
    expect(title).toBe("Delete account?");
    expect(message).toMatch(/can't be undone/);
    buttons.find((button) => button.text === "Cancel")?.onPress?.();
    expect(mockDeleteAccount.mutate).not.toHaveBeenCalled();

    buttons.find((button) => button.text === "Delete account")?.onPress?.();
    expect(mockDeleteAccount.mutate).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("can't start a second deletion while one runs", async () => {
    mockDeleteAccount.isPending = true;
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = await renderProfile();

    await fireEvent.press(screen.getByText("Deleting…"));

    expect(screen.queryByRole("button", { name: "Delete account" })).toBeNull();
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("keeps a focused field above the keyboard and lets taps through", async () => {
    await renderProfile();

    const [scroll] = scrollViews();
    expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);
    expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
  });

  it("scrolls the whole Kitchen basics card above the keyboard when adding a basic", async () => {
    const screen = await renderProfile();
    const scrollToKeyboard = mockScrollToKeyboard();

    await fireEvent(screen.getByLabelText("New kitchen basic"), "focus");
    await showKeyboard();

    const card = expect.objectContaining({
      props: expect.objectContaining({ testID: "kitchen-basics-card" }),
    });
    expect(scrollToKeyboard).toHaveBeenCalledWith(card, 12, true);
  });

  it("leaves the scroll alone when the keyboard opens for no basics field", async () => {
    const screen = await renderProfile();
    const scrollToKeyboard = mockScrollToKeyboard();
    const field = screen.getByLabelText("New kitchen basic");

    await showKeyboard();
    await fireEvent(field, "focus");
    await fireEvent(field, "blur");
    await showKeyboard();

    expect(scrollToKeyboard).not.toHaveBeenCalled();
  });
});

function mockScrollToKeyboard() {
  const scrollToKeyboard = jest.mocked(
    ScrollView.prototype.scrollResponderScrollNativeHandleToKeyboard,
  );
  scrollToKeyboard.mockClear();
  return scrollToKeyboard;
}

async function showKeyboard() {
  await act(() => {
    DeviceEventEmitter.emit("keyboardDidShow", {
      duration: 250,
      easing: "keyboard",
      endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 },
    });
  });
}
