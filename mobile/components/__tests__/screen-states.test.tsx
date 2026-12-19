import { AccessibilityInfo } from "react-native";
import { render, screen } from "@testing-library/react-native";
import ErrorState from "@/components/ErrorState";
import LoadingState from "@/components/LoadingState";

const announce = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);

beforeEach(() => announce.mockClear());

it("announces the error title and message when it appears", () => {
  render(<ErrorState title="Couldn't load your fridge" message="Check your connection." />);

  expect(announce).toHaveBeenCalledTimes(1);
  expect(announce).toHaveBeenCalledWith(
    "Error. Couldn't load your fridge. Check your connection.",
    { queue: true },
  );
});

it("announces again when the error changes", () => {
  const { rerender } = render(<ErrorState title="Couldn't save" message="Try again." />);
  rerender(<ErrorState title="Couldn't delete" message="Try again." />);

  expect(announce).toHaveBeenLastCalledWith("Error. Couldn't delete. Try again.", { queue: true });
  expect(announce).toHaveBeenCalledTimes(2);
});

it("reads the loading label as one progress element", () => {
  render(<LoadingState label="Looking up barcode" />);

  expect(screen.getByRole("progressbar", { name: "Looking up barcode" })).toBeOnTheScreen();
});

it("names an unlabeled spinner Loading", () => {
  render(<LoadingState />);

  expect(screen.getByRole("progressbar", { name: "Loading" })).toBeOnTheScreen();
});
