import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Card } from "@/components/ui/card";
import { card, colors, spacing } from "@/constants/theme";

it("draws the shared card treatment with a shadow and a border line", async () => {
  await render(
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
        borderWidth: 1,
        borderColor: colors.light.border,
        shadowOpacity: card.shadowOpacity,
        padding: spacing.cardPad,
      }),
    ]),
  );
  expect(screen.getByText("Inside")).toBeOnTheScreen();
});

it("drops the padding when padded is false", async () => {
  await render(
    <Card testID="card" padded={false}>
      <Text>Edge to edge</Text>
    </Card>,
  );

  expect(screen.getByTestId("card")).toHaveStyle({ padding: 0 });
});

it("is one labelled button when given onPress", async () => {
  const onPress = jest.fn();
  await render(
    <Card onPress={onPress} accessibilityLabel="Open batch">
      <Text>Batch</Text>
    </Card>,
  );

  await fireEvent.press(screen.getByRole("button", { name: "Open batch" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("is not a button without onPress", async () => {
  await render(
    <Card>
      <Text>Static</Text>
    </Card>,
  );

  expect(screen.queryByRole("button")).toBeNull();
});
