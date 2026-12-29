import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ScrollView, StyleSheet, Text } from "react-native";
import HomeRow, { HomeRail } from "@/components/home/home-row";

function card(key: string, width = 150) {
  return { key, width, node: <Text>{key}</Text> };
}

it("scrolls several cards sideways from screen edge to screen edge", () => {
  render(<HomeRow title="This week" cards={[card("used"), card("meals"), card("calories")]} />);

  const rail = screen.UNSAFE_getByType(ScrollView);
  expect(rail.props.horizontal).toBe(true);
  expect(StyleSheet.flatten(rail.props.contentContainerStyle)).toMatchObject({
    paddingHorizontal: 16,
    gap: 10,
  });
  expect(StyleSheet.flatten(rail.props.style) ?? {}).not.toHaveProperty("marginHorizontal");
  expect(screen.getByRole("header", { name: "This week" })).toBeTruthy();
});

it("keeps each card at its own width rather than squeezing it to fit", () => {
  render(<HomeRow title="This week" cards={[card("used"), card("meals")]} />);

  for (const key of ["used", "meals"]) {
    expect(StyleSheet.flatten(screen.getByTestId(`home-card-${key}`).props.style)).toEqual({
      width: 150,
    });
  }
});

it("lets a row's only card span the width instead of scrolling", () => {
  render(<HomeRow title="Needs a look" cards={[card("expired", 300)]} />);

  expect(screen.UNSAFE_queryByType(ScrollView)).toBeNull();
  expect(screen.queryByTestId("home-card-expired")).toBeNull();
  expect(screen.getByText("expired")).toBeTruthy();
});

it("insets a row's only card from the screen edges unless it scrolls its own items", () => {
  const { rerender } = render(<HomeRow title="Needs a look" cards={[card("expired", 300)]} />);
  const inset = () => StyleSheet.flatten(screen.getByText("expired").parent!.parent!.props.style);
  expect(inset()).toEqual({ paddingHorizontal: 16 });

  rerender(<HomeRow title="Use it up" cards={[{ ...card("foods", 300), edgeToEdge: true }]} />);
  expect(StyleSheet.flatten(screen.getByText("foods").parent!.parent!.props.style)).toEqual({
    paddingHorizontal: 0,
  });
});

it("shows the row's link and follows it", () => {
  const onPress = jest.fn();
  render(
    <HomeRow title="Use it up" action={{ label: "See all", onPress }} cards={[card("food")]} />,
  );

  fireEvent.press(screen.getByRole("link", { name: "See all" }));

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("stops on one item at a time when the items share a width", () => {
  render(
    <HomeRail accessibilityLabel="Foods to use soon" snapWidth={300}>
      <Text>Milk</Text>
    </HomeRail>,
  );

  expect(screen.UNSAFE_getByType(ScrollView).props.snapToInterval).toBe(310);
});

it("draws no heading for a row whose title is hidden", () => {
  render(<HomeRow title="Needs a look" titleHidden cards={[card("expired", 300)]} />);

  expect(screen.queryByRole("header")).toBeNull();
  expect(screen.getByText("expired")).toBeTruthy();
});
