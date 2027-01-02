import { useEffect } from "react";
import { Text, View } from "react-native";
import { act, render, screen, waitFor } from "@testing-library/react-native";

const mockReplace = jest.fn();
let mockSegments = ["(auth)", "login"];
jest.mock("expo-router", () => ({
  router: { replace: (...args: unknown[]) => mockReplace(...args) },
  useSegments: () => mockSegments,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, right: 0, bottom: 34, left: 0 }),
}));
jest.mock("@/components/sign-in/sign-in-page", () => {
  const { useEffect } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return function MockSignInPage({
    leaving,
  }: {
    leaving: { onPlaced: (button: object) => void };
  }) {
    const { onPlaced } = leaving;
    useEffect(
      () => onPlaced({ x: 24, y: 650, width: 342, height: 54 }),
      [onPlaced],
    );
    return <View testID="leaving-page" />;
  };
});

import SignInOpeningStage from "@/components/sign-in/sign-in-opening";
import { useSignInOpeningStore } from "@/stores/signInOpening";

const mounted = jest.fn();
function Navigator() {
  useEffect(() => mounted(), []);
  return <Text>Screens</Text>;
}
const stage = () => (
  <View>
    <SignInOpeningStage>
      <Navigator />
    </SignInOpeningStage>
  </View>
);
const hidden = { includeHiddenElements: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockSegments = ["(auth)", "login"];
  useSignInOpeningStore.setState({ isSigningIn: false, opening: null });
});

it("shows only the app's screens when nobody is signing in", async () => {
  await render(stage());

  expect(screen.getByText("Screens")).toBeOnTheScreen();
  expect(screen.queryByTestId("leaving-page", hidden)).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
});

it("goes Home behind the sign-in page, then removes the page", async () => {
  const view = await render(stage());

  await act(() =>
    useSignInOpeningStore.setState({
      opening: { provider: "google", pageSeconds: 3 },
    }),
  );
  expect(screen.getByTestId("leaving-page", hidden)).toBeOnTheScreen();
  expect(mockReplace).toHaveBeenCalledWith("/(tabs)");

  mockSegments = ["(tabs)"];
  await view.rerender(stage());
  await waitFor(
    () => expect(useSignInOpeningStore.getState().opening).toBeNull(),
    { timeout: 3000 },
  );
  expect(screen.queryByTestId("leaving-page", hidden)).toBeNull();
  expect(screen.getByText("Screens")).toBeOnTheScreen();
  expect(mounted).toHaveBeenCalledTimes(1);
});
