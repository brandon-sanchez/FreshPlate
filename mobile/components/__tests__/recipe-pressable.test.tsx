import React from "react";
import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

const mockReducedMotion = { current: true };
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion.current,
}));

import { RecipePressable } from "@/components/recipe-motion";

async function renderButton(style?: { opacity: number }) {
  await render(
    <RecipePressable accessibilityRole="button" accessibilityLabel="Done" onPress={() => {}} style={style}>
      <Text>Done</Text>
    </RecipePressable>,
  );
  return screen.getByRole("button", { name: "Done" });
}

beforeEach(() => {
  mockReducedMotion.current = true;
});

it("dims while held when Reduce Motion is on, and comes back on release", async () => {
  const button = await renderButton();
  expect(button).toHaveStyle({ opacity: 1 });

  await fireEvent(button, "pressIn");
  expect(button).toHaveStyle({ opacity: 0.6 });

  await fireEvent(button, "pressOut");
  expect(button).toHaveStyle({ opacity: 1 });
});

it("dims from the caller's own opacity", async () => {
  const button = await renderButton({ opacity: 0.5 });

  await fireEvent(button, "pressIn");

  expect(button).toHaveStyle({ opacity: 0.3 });
});

it("leaves opacity alone when Reduce Motion is off", async () => {
  mockReducedMotion.current = false;
  const button = await renderButton();

  await fireEvent(button, "pressIn");

  expect(button).not.toHaveStyle({ opacity: 0.6 });
});
