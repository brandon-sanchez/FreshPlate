import { Alert, Platform } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

const mockSignInWithGoogle = jest.fn();
const mockSignInWithApple = jest.fn();
jest.mock("@/stores/auth", () => {
  const state = {
    user: { id: "u1" },
    signInWithGoogle: () => mockSignInWithGoogle(),
    signInWithApple: () => mockSignInWithApple(),
  };
  const useAuthStore = (selector: (s: typeof state) => unknown) => selector(state);
  return { useAuthStore: Object.assign(useAuthStore, { getState: () => state }) };
});
const mockLoadProfile = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => mockLoadProfile() }) }),
    }),
  },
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
import { useSignInOpeningStore } from "@/stores/signInOpening";

const client = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity } },
});
const renderLogin = () =>
  render(<LoginScreen />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

const google = () => screen.getByRole("button", { name: "Continue with Google" });
let alert: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  client.clear();
  useSignInOpeningStore.setState({ isSigningIn: false, opening: null });
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

it("ignores more taps while signing in", async () => {
  mockSignInWithGoogle.mockReturnValue(new Promise(() => {}));
  await renderLogin();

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
  await renderLogin();

  await fireEvent.press(google());

  await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
  expect(alert).toHaveBeenCalledWith("Couldn’t sign you in", fix, [
    expect.objectContaining({ text: "OK" }),
  ]);
  expect(google()).toBeEnabled();
});

it("shows nothing when someone closes Apple's sheet", async () => {
  mockSignInWithApple.mockResolvedValue(false);
  await renderLogin();

  await fireEvent.press(screen.getByLabelText("Continue with Apple"));

  await waitFor(() => expect(google()).toBeEnabled());
  expect(alert).not.toHaveBeenCalled();
  expect(useSignInOpeningStore.getState()).toEqual({
    isSigningIn: false,
    opening: null,
  });
});

it("opens Home only once the name to greet is loaded", async () => {
  mockSignInWithGoogle.mockResolvedValue(true);
  let finishLoading = (_: unknown) => {};
  mockLoadProfile.mockReturnValue(
    new Promise((resolve) => {
      finishLoading = resolve;
    }),
  );
  await renderLogin();

  await fireEvent.press(google());
  await waitFor(() => expect(mockLoadProfile).toHaveBeenCalled());
  expect(useSignInOpeningStore.getState()).toEqual({
    isSigningIn: true,
    opening: null,
  });

  finishLoading({ data: { id: "u1", display_name: "Sam" }, error: null });
  await waitFor(() =>
    expect(useSignInOpeningStore.getState()).toMatchObject({
      isSigningIn: false,
      opening: { provider: "google" },
    }),
  );
});

it("offers only Google on Android", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await renderLogin();

  expect(google()).toBeOnTheScreen();
  expect(screen.queryByLabelText("Continue with Apple")).toBeNull();
});
