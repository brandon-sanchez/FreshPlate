import { AccessibilityInfo, Text } from "react-native";
import { isHiddenFromAccessibility, render, screen } from "@testing-library/react-native";
import EmptyState, { EmptyStateIcon } from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import LoadingState from "@/components/LoadingState";

const announce = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);

beforeEach(() => announce.mockClear());

it("announces the error title and message when it appears", async () => {
  await render(<ErrorState title="Couldn't load your fridge" message="Check your connection." />);

  expect(announce).toHaveBeenCalledTimes(1);
  expect(announce).toHaveBeenCalledWith(
    "Error. Couldn't load your fridge. Check your connection.",
    { queue: true },
  );
});

it("announces again when the error changes", async () => {
  const { rerender } = await render(<ErrorState title="Couldn't save" message="Try again." />);
  await rerender(<ErrorState title="Couldn't delete" message="Try again." />);

  expect(announce).toHaveBeenLastCalledWith("Error. Couldn't delete. Try again.", { queue: true });
  expect(announce).toHaveBeenCalledTimes(2);
});

it("shows no eyebrow label above the error title", async () => {
  await render(<ErrorState title="Couldn't load your fridge" />);

  expect(screen.queryByText(/^error$/i)).toBeNull();
  expect(screen.getByRole("header", { name: "Couldn't load your fridge" })).toBeOnTheScreen();
});

it("hides the empty-state icon from screen readers", async () => {
  await render(
    <EmptyState
      icon={
        <EmptyStateIcon>
          <Text>glyph</Text>
        </EmptyStateIcon>
      }
      title="Nothing saved yet"
    />,
  );

  expect(isHiddenFromAccessibility(screen.getByText("glyph", { includeHiddenElements: true }))).toBe(true);
  expect(screen.getByRole("header", { name: "Nothing saved yet" })).toBeOnTheScreen();
});

it("reads the loading label as one progress element", async () => {
  await render(<LoadingState label="Looking up barcode" />);

  expect(screen.getByRole("progressbar", { name: "Looking up barcode" })).toBeOnTheScreen();
});

it("names an unlabeled spinner Loading", async () => {
  await render(<LoadingState />);

  expect(screen.getByRole("progressbar", { name: "Loading" })).toBeOnTheScreen();
});
