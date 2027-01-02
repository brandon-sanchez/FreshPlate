import { Alert, Platform } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

const mockSignInWithGoogle = jest.fn();
const mockSignInWithApple = jest.fn();
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      signInWithGoogle: mockSignInWithGoogle,
      signInWithApple: mockSignInWithApple,
    }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, right: 0, bottom: 34, left: 0 }),
}));
jest.mock("expo-apple-authentication", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable accessibilityLabel="Continue with Apple" onPress={onPress} />
    ),
    AppleAuthenticationButtonType: {},
    AppleAuthenticationButtonStyle: {},
  };
});

import LoginScreen from "@/app/(auth)/login";

const google = () => screen.getByRole("button", { name: "Continue with Google" });
let alert: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

it("ignores more taps while signing in", async () => {
  mockSignInWithGoogle.mockReturnValue(new Promise(() => {}));
  await render(<LoginScreen />);

  await fireEvent.press(google());

  expect(google()).toBeDisabled();
  expect(google()).toBeBusy();
  await fireEvent.press(google());
  expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
});

it.each([
  ["Network request failed", "Check your internet and try again."],
  ["Database error saving new user", "Wait a moment and try again."],
])("says what to do after “%s”, and allows another try", async (reason, fix) => {
  mockSignInWithGoogle.mockRejectedValue(new Error(reason));
  await render(<LoginScreen />);

  await fireEvent.press(google());

  await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
  expect(alert).toHaveBeenCalledWith("Couldn’t sign you in", fix, [
    expect.objectContaining({ text: "OK" }),
  ]);
  expect(google()).toBeEnabled();
});

it("shows nothing when someone closes Apple's sheet", async () => {
  mockSignInWithApple.mockRejectedValue(
    Object.assign(new Error("canceled"), { code: "ERR_REQUEST_CANCELED" }),
  );
  await render(<LoginScreen />);

  await fireEvent.press(screen.getByLabelText("Continue with Apple"));

  await waitFor(() => expect(google()).toBeEnabled());
  expect(alert).not.toHaveBeenCalled();
});

it("offers only Google on Android", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await render(<LoginScreen />);

  expect(google()).toBeOnTheScreen();
  expect(screen.queryByLabelText("Continue with Apple")).toBeNull();
});
