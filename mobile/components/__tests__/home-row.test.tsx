import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import HomeRow from "@/components/home/home-row";
import { scrollViews } from "@/test-utils/scroll-views";

function card(key: string, width = 150) {
  return { key, width, node: <Text>{key}</Text> };
}

it("scrolls several cards sideways from screen edge to screen edge", async () => {
  await render(<HomeRow title="This week" cards={[card("used"), card("meals"), card("calories")]} />);

  const rail = screen.getByLabelText("This week");
  expect(rail.props.horizontal).toBe(true);
  expect(StyleSheet.flatten(rail.props.contentContainerStyle)).toMatchObject({
    paddingHorizontal: 16,
    gap: 10,
  });
  expect(StyleSheet.flatten(rail.props.style) ?? {}).not.toHaveProperty("marginHorizontal");
  expect(screen.getByRole("header", { name: "This week" })).toBeTruthy();
});

it("keeps each card at its own width rather than squeezing it to fit", async () => {
  await render(<HomeRow title="This week" cards={[card("used"), card("meals")]} />);

  for (const key of ["used", "meals"]) {
    expect(StyleSheet.flatten(screen.getByTestId(`home-card-${key}`).props.style)).toEqual({
      width: 150,
    });
  }
});

it("lets a row's only card span the width instead of scrolling", async () => {
  await render(<HomeRow title="Needs a look" cards={[card("expired", 300)]} />);

  expect(scrollViews()).toEqual([]);
  expect(screen.queryByTestId("home-card-expired")).toBeNull();
  expect(screen.getByText("expired")).toBeTruthy();
});

it("insets a row's only card from the screen edges unless it scrolls its own items", async () => {
  const { rerender } = await render(<HomeRow title="Needs a look" cards={[card("expired", 300)]} />);
  const inset = () => StyleSheet.flatten(screen.getByText("expired").parent!.props.style);
  expect(inset()).toEqual({ paddingHorizontal: 16 });

  await rerender(<HomeRow title="Use it up" cards={[{ ...card("foods", 300), edgeToEdge: true }]} />);
  expect(StyleSheet.flatten(screen.getByText("foods").parent!.props.style)).toEqual({
    paddingHorizontal: 0,
  });
});

it("shows the row's link and follows it", async () => {
  const onPress = jest.fn();
  await render(
    <HomeRow title="Use it up" action={{ label: "See all", onPress }} cards={[card("food")]} />,
  );

  await fireEvent.press(screen.getByRole("link", { name: "See all" }));

  expect(onPress).toHaveBeenCalledTimes(1);
});
