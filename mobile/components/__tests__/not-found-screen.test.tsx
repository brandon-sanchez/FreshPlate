import { fireEvent, render, screen } from "@testing-library/react-native";
import NotFoundScreen from "@/app/+not-found";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@expo/vector-icons/Feather", () => () => null);

it("explains the missing page and returns Home", async () => {
  await render(<NotFoundScreen />);

  expect(screen.getByText("This page doesn't exist")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Go to Home" }));
  expect(mockReplace).toHaveBeenCalledWith("/");
});
