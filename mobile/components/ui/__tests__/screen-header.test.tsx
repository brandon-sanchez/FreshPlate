import { Text } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { ScreenHeader } from "@/components/ui/screen-header";
import { fonts, fontSize } from "@/constants/theme";

it("renders the title as a header in the display face", async () => {
  await render(<ScreenHeader title="Inventory" />);

  expect(screen.getByRole("header", { name: "Inventory" })).toHaveStyle({
    fontFamily: fonts.display,
    fontSize: fontSize.largeTitle,
  });
});

it("renders the accessory and the content below", async () => {
  await render(
    <ScreenHeader title="Recipes" accessory={<Text>Filter</Text>}>
      <Text>33 items</Text>
    </ScreenHeader>,
  );

  expect(screen.getByText("Filter")).toBeOnTheScreen();
  expect(screen.getByText("33 items")).toBeOnTheScreen();
});
