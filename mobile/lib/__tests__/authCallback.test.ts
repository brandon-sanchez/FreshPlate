import * as Linking from "expo-linking";
import { redirectSystemPath } from "@/app/+native-intent";

jest.mock("expo-linking", () => ({ createURL: jest.fn() }));

const CALLBACK = "exp://192.168.1.5:8081/--/auth/callback";

beforeEach(() => {
  jest.mocked(Linking.createURL).mockReturnValue(CALLBACK);
});

it("keeps the router from opening the sign-in callback", () => {
  expect(
    redirectSystemPath({
      path: `${CALLBACK}#access_token=a&refresh_token=r`,
      initial: false,
    }),
  ).toBe("");
});

it("passes other links through", () => {
  const recipe = "exp://192.168.1.5:8081/--/cook";
  expect(redirectSystemPath({ path: recipe, initial: true })).toBe(recipe);
});
