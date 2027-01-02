import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SectionHeader } from "@/components/ui/section-header";
import { colors, fontSize } from "@/constants/theme";

it("renders an uppercase caption title as a header", async () => {
  await render(<SectionHeader title="Kitchen basics" />);

  expect(screen.getByRole("header", { name: "Kitchen basics" })).toHaveStyle({
    fontSize: fontSize.caption,
    textTransform: "uppercase",
    color: colors.light.textMuted,
  });
});

it("shows the count and subtitle", async () => {
  await render(<SectionHeader title="Expired" count={13} subtitle="Toss or keep these" />);

  expect(screen.getByText("13")).toBeOnTheScreen();
  expect(screen.getByText("Toss or keep these")).toBeOnTheScreen();
});

it("colors the title by tone", async () => {
  await render(<SectionHeader title="Expired" tone="crit" />);

  expect(screen.getByText("Expired")).toHaveStyle({ color: colors.light.crit });
});

it("calls the action's onPress from its link", async () => {
  const onPress = jest.fn();
  await render(
    <SectionHeader
      title="Expired"
      action={{ label: "See all", onPress, accessibilityLabel: "See all expired" }}
    />,
  );

  await fireEvent.press(screen.getByRole("link", { name: "See all expired" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("makes the heading a toggle button when given onPress", async () => {
  const onPress = jest.fn();
  await render(
    <SectionHeader
      title="Fridge"
      count={4}
      leading={<Text>chevron</Text>}
      onPress={onPress}
      accessibilityLabel="Fridge, 4 items"
      accessibilityState={{ expanded: true }}
    />,
  );

  const toggle = screen.getByRole("button", { name: "Fridge, 4 items" });
  expect(toggle).toBeExpanded();
  await fireEvent.press(toggle);
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("header")).toBeNull();
});
