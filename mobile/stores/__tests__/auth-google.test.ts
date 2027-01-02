import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth";

const SESSION = { access_token: "a", user: { id: "u1" } } as Session;
const EXPO_GO_CALLBACK = "exp://127.0.0.1:8091/--/auth/callback";

const mockLoadHousehold = jest.fn();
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
      signOut: jest.fn(),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => mockLoadHousehold() }) }),
    }),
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
  browser.dismissAuthSession.mockReset();
  linking.createURL.mockReturnValue(EXPO_GO_CALLBACK);
  auth.signInWithOAuth.mockResolvedValue({
    data: { provider: "google", url: "https://auth.example/authorize" },
    error: null,
  });
  auth.setSession.mockResolvedValue({
    data: { session: SESSION, user: SESSION.user },
    error: null,
  });
  mockLoadHousehold.mockResolvedValue({
    data: { household_id: "h1" },
    error: null,
  });
  useAuthStore.setState({ session: null, user: null, householdId: null });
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

const returnWithTokens = () =>
  browser.openAuthSessionAsync.mockResolvedValue({
    type: "success",
    url: `${EXPO_GO_CALLBACK}#access_token=a&refresh_token=r`,
  });

it("has the household ready once signing in resolves", async () => {
  returnWithTokens();

  await expect(useAuthStore.getState().signInWithGoogle()).resolves.toBe(true);

  expect(useAuthStore.getState()).toMatchObject({
    session: SESSION,
    householdId: "h1",
  });
});

it("resolves to false when someone closes the browser", async () => {
  browser.openAuthSessionAsync.mockResolvedValue({
    type: "cancel",
  } as WebBrowser.WebBrowserAuthSessionResult);

  await expect(useAuthStore.getState().signInWithGoogle()).resolves.toBe(false);

  expect(auth.setSession).not.toHaveBeenCalled();
});

it.each([
  ["is missing", { data: null, error: null }],
  ["fails to load", { data: null, error: new Error("Network request failed") }],
])("signs out and rejects when the household %s", async (_case, household) => {
  returnWithTokens();
  mockLoadHousehold.mockResolvedValue(household);

  await expect(useAuthStore.getState().signInWithGoogle()).rejects.toThrow();

  expect(auth.signOut).toHaveBeenCalled();
  expect(useAuthStore.getState().session).toBeNull();
});
