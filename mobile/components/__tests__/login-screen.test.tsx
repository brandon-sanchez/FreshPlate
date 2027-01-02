import React from "react";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ signInWithGoogle: jest.fn(), signInWithApple: jest.fn() }),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@expo/vector-icons/FontAwesome", () => () => null);

import LoginScreen from "@/app/(auth)/login";

it("fades the Google button in as one layer", async () => {
  await render(<LoginScreen />);

  let fading = screen.getByRole("button", { name: "Continue with Google" }).parent;
  while (
    fading &&
    (typeof fading.type !== "string" ||
      StyleSheet.flatten(fading.props.style)?.opacity === undefined)
  ) {
    fading = fading.parent;
  }

  expect(fading?.props.needsOffscreenAlphaCompositing).toBe(true);
});
