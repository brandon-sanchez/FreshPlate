import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { GestureHandlerRootView, RectButton, State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import LotOutcomeSwipe from "@/components/LotOutcomeSwipe";

jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
jest.mock("expo-haptics", () => ({
  impactAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Medium: "medium", Light: "light" },
}));
const mockRecord = jest.fn();
jest.mock("@/hooks/useLotOutcome", () => ({ useLotOutcome: () => ({ record: mockRecord }) }));
jest.mock("react-native-gesture-handler", () => ({
  ...jest.requireActual("react-native-gesture-handler"),
  RectButton: jest.fn(() => null),
}));

async function liftFingerFromToss({ pointerInside }: { pointerInside: boolean }) {
  await render(
    <GestureHandlerRootView>
      <LotOutcomeSwipe lotIds={["lot-5"]} name="Cheddar">
        <Text>Cheddar</Text>
      </LotOutcomeSwipe>
    </GestureHandlerRootView>,
  );
  await act(() =>
    fireGestureHandler(getByGestureTestId("lot-swipe:lot-5"), [
      { state: State.BEGAN },
      { state: State.ACTIVE },
      { state: State.END, translationX: -160 },
    ]),
  );
  const toss = jest
    .mocked(RectButton)
    .mock.calls.map(([props]) => props)
    .findLast((props) => props.accessibilityLabel === "Toss");
  await act(() => toss?.onPress?.(pointerInside));
}

beforeEach(() => jest.clearAllMocks());

it("tosses the batch when the finger lifts on Toss", async () => {
  await liftFingerFromToss({ pointerInside: true });
  expect(mockRecord).toHaveBeenCalledWith(
    { lotIds: ["lot-5"], outcome: "tossed", name: "Cheddar" },
    expect.any(Function),
  );
});

it("tosses nothing when the finger slides off Toss before lifting", async () => {
  await liftFingerFromToss({ pointerInside: false });
  expect(jest.mocked(RectButton)).toHaveBeenCalled();
  expect(mockRecord).not.toHaveBeenCalled();
});
