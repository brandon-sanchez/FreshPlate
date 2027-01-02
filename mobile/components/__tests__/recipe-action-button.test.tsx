import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import RecipeActionButton from "@/components/recipe-action-button";

jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("@expo/vector-icons/Feather", () => () => null);

describe("RecipeActionButton", () => {
  it("keeps one accessible action while focused and activates the chosen variant", async () => {
    const generate = jest.fn();
    const edit = jest.fn();
    const { getByRole, getAllByRole } = await render(
      <>
        <RecipeActionButton label="Generate recipes" onPress={generate} />
        <RecipeActionButton
          label="Edit answers"
          variant="secondary"
          onPress={edit}
        />
      </>,
    );

    const primary = getByRole("button", { name: "Generate recipes" });
    await fireEvent(primary, "focus");
    expect(getAllByRole("button")).toHaveLength(2);
    await fireEvent.press(primary);
    await fireEvent.press(getByRole("button", { name: "Edit answers" }));

    expect(generate).toHaveBeenCalledTimes(1);
    expect(edit).toHaveBeenCalledTimes(1);
  });

  it("exposes a disabled action without accepting a press", async () => {
    const onPress = jest.fn();
    const { getByRole } = await render(
      <RecipeActionButton
        label="Generate recipes"
        disabled
        onPress={onPress}
      />,
    );
    const button = getByRole("button", { name: "Generate recipes" });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});
