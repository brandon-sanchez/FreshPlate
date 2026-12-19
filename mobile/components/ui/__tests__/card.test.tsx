import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Card } from "@/components/ui/card";
import { card, colors, spacing } from "@/constants/theme";

it("draws the shared card treatment with a shadow and no border", () => {
  render(
    <Card testID="card">
      <Text>Inside</Text>
    </Card>,
  );

  const style = screen.getByTestId("card").props.style;
  expect(style).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        backgroundColor: colors.light.surface,
        borderRadius: card.borderRadius,
        shadowOpacity: card.shadowOpacity,
        padding: spacing.cardPad,
      }),
    ]),
  );
  expect(JSON.stringify(style)).not.toContain("borderWidth");
  expect(screen.getByText("Inside")).toBeOnTheScreen();
});

it("drops the padding when padded is false", () => {
  render(
    <Card testID="card" padded={false}>
      <Text>Edge to edge</Text>
    </Card>,
  );

  expect(screen.getByTestId("card")).toHaveStyle({ padding: 0 });
});

it("is one labelled button when given onPress", () => {
  const onPress = jest.fn();
  render(
    <Card onPress={onPress} accessibilityLabel="Open batch">
      <Text>Batch</Text>
    </Card>,
  );

  fireEvent.press(screen.getByRole("button", { name: "Open batch" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("is not a button without onPress", () => {
  render(
    <Card>
      <Text>Static</Text>
    </Card>,
  );

  expect(screen.queryByRole("button")).toBeNull();
});
