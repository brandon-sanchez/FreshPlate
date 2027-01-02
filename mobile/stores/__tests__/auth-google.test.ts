import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth";

const EXPO_GO_CALLBACK = "exp://127.0.0.1:8091/--/auth/callback";

jest.mock("expo-linking", () => ({
  createURL: jest.fn(),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: jest.fn(),
  dismissAuthSession: jest.fn(),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      signInWithOAuth: jest.fn(),
      setSession: jest.fn(),
    },
  },
}));

const linking = jest.mocked(Linking);
const browser = jest.mocked(WebBrowser);
const auth = jest.mocked(supabase.auth);

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(() => {
  jest.clearAllMocks();
  linking.createURL.mockReturnValue(EXPO_GO_CALLBACK);
  auth.signInWithOAuth.mockResolvedValue({
    data: { provider: "google", url: "https://auth.example/authorize" },
    error: null,
  });
  auth.setSession.mockResolvedValue({
    data: { session: null, user: null },
    error: null,
  });
});

it("sends Google back to the app's own callback URL", async () => {
  browser.openAuthSessionAsync.mockResolvedValue({
    type: "success",
    url: `${EXPO_GO_CALLBACK}#access_token=a&refresh_token=r`,
  });

  await useAuthStore.getState().signInWithGoogle();

  expect(linking.createURL).toHaveBeenCalledWith("auth/callback");
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: "google",
    options: expect.objectContaining({
      redirectTo: EXPO_GO_CALLBACK,
      skipBrowserRedirect: true,
    }),
  });
  expect(browser.openAuthSessionAsync).toHaveBeenCalledWith(
    "https://auth.example/authorize",
    EXPO_GO_CALLBACK,
  );
  expect(auth.setSession).toHaveBeenCalledWith({
    access_token: "a",
    refresh_token: "r",
  });
});

it("asks Google to show its account picker every time", async () => {
  browser.openAuthSessionAsync.mockResolvedValue({
    type: "success",
    url: `${EXPO_GO_CALLBACK}#access_token=a&refresh_token=r`,
  });

  await useAuthStore.getState().signInWithGoogle();

  expect(auth.signInWithOAuth).toHaveBeenCalledWith(
    expect.objectContaining({
      options: expect.objectContaining({
        queryParams: { prompt: "select_account" },
      }),
    }),
  );
});

it("finishes from a deep link to the callback URL", async () => {
  browser.openAuthSessionAsync.mockReturnValue(new Promise(() => {}));
  const signIn = useAuthStore.getState().signInWithGoogle();
  await new Promise(setImmediate);
  const listener = linking.addEventListener.mock.calls[0][1];
  listener({
    url: "freshplate://auth/callback#access_token=x&refresh_token=y",
  });
  listener({ url: `${EXPO_GO_CALLBACK}#access_token=a&refresh_token=r` });

  await signIn;

  expect(auth.setSession).toHaveBeenCalledTimes(1);
  expect(auth.setSession).toHaveBeenCalledWith({
    access_token: "a",
    refresh_token: "r",
  });
});

it("finishes on Android, where there is no auth session to dismiss", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  browser.dismissAuthSession.mockImplementation(() => {
    throw new Error("WebBrowser.dismissBrowser is not available");
  });
  browser.openAuthSessionAsync.mockResolvedValue({
    type: "success",
    url: `${EXPO_GO_CALLBACK}#access_token=a&refresh_token=r`,
  });

  await useAuthStore.getState().signInWithGoogle();

  expect(browser.dismissAuthSession).not.toHaveBeenCalled();
  expect(auth.setSession).toHaveBeenCalledWith({
    access_token: "a",
    refresh_token: "r",
  });
});
