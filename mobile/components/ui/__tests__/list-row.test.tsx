import { Switch, Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ListRow } from "@/components/ui/list-row";

jest.mock("@expo/vector-icons/FontAwesome", () => () => null);
import { colors, fontSize } from "@/constants/theme";

it("shows the label, detail and value", () => {
  render(<ListRow label="Appearance" detail="Light or dark" value="Matches your device" />);

  expect(screen.getByText("Appearance")).toHaveStyle({ fontSize: fontSize.callout, color: colors.light.text });
  expect(screen.getByText("Light or dark")).toBeOnTheScreen();
  expect(screen.getByText("Matches your device")).toHaveStyle({ color: colors.light.textMuted });
});

it("reads the label, detail and value to screen readers", () => {
  render(<ListRow label="Appearance" detail="Light or dark" value="Matches your device" />);

  expect(screen.getByLabelText("Appearance, Light or dark, Matches your device")).toBeOnTheScreen();
});

it("is a button that calls onPress", () => {
  const onPress = jest.fn();
  render(<ListRow label="Sign out" onPress={onPress} />);

  fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("is not a button without onPress", () => {
  render(<ListRow label="Version" value="0.1" />);

  expect(screen.queryByRole("button")).toBeNull();
});

it("does not read a display-only row as dimmed", () => {
  render(<ListRow label="Appearance" value="Matches your device" />);

  expect(screen.getByLabelText("Appearance, Matches your device")).not.toBeDisabled();
});

it("colors the label for destructive rows", () => {
  render(<ListRow label="Delete account" tone="crit" onPress={jest.fn()} />);

  expect(screen.getByText("Delete account")).toHaveStyle({ color: colors.light.crit });
});

it("renders leading and trailing content", () => {
  render(
    <ListRow
      label="Notifications"
      leading={<Text>icon</Text>}
      trailing={<Switch testID="toggle" value />}
    />,
  );

  expect(screen.getByText("icon")).toBeOnTheScreen();
  expect(screen.getByTestId("toggle")).toBeOnTheScreen();
});

it("uses the custom accessibility label", () => {
  render(<ListRow label="Delete account" accessibilityLabel="Delete your account" onPress={jest.fn()} />);

  expect(screen.getByRole("button", { name: "Delete your account" })).toBeOnTheScreen();
});
