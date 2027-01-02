let mockReducedMotion = true;
jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => mockReducedMotion,
}));
import React from "react";
import { Keyboard } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";

jest.mock("@expo/vector-icons/Feather", () => {
  const MockIcon = () => null;
  return MockIcon;
});

import RecipePreferenceFlow from "@/components/recipe-preference-flow";

describe("RecipePreferenceFlow", () => {
  afterEach(() => {
    mockReducedMotion = true;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("collects all six answers and returns them when generation starts", async () => {
    const onComplete = jest.fn();
    const onCancel = jest.fn();
    const { getByTestId, getByText } = await render(
      <RecipePreferenceFlow onComplete={onComplete} onCancel={onCancel} />,
    );

    expect(getByText("Which meal?")).toBeTruthy();
    expect(getByText("Step 1 of 6")).toBeTruthy();

    await fireEvent.press(getByTestId("recipe-preference-option-meal-2"));
    await fireEvent.press(getByTestId("recipe-preference-option-time-1"));
    await fireEvent.press(getByTestId("recipe-preference-option-mood-0"));
    await fireEvent.press(getByTestId("recipe-preference-option-cuisine-2"));
    await fireEvent.press(getByTestId("recipe-preference-option-diet-3"));
    await fireEvent.changeText(
      getByTestId("recipe-preference-occasion"),
      "date night",
    );
    await fireEvent.press(getByTestId("recipe-preference-next"));

    expect(onComplete).toHaveBeenCalledWith({
      meal: "Dinner",
      time: "<30 min",
      mood: "Comfort",
      cuisine: "Italian",
      diet: "Vegetarian",
      occasion: "date night",
    });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("can stop at any step and generate with only the answers collected so far", async () => {
    const onComplete = jest.fn();
    const { getByTestId } = await render(
      <RecipePreferenceFlow onComplete={onComplete} onCancel={jest.fn()} />,
    );

    await fireEvent.press(getByTestId("recipe-preference-option-meal-2"));
    await fireEvent.press(getByTestId("recipe-preference-option-time-1"));
    await fireEvent.press(getByTestId("recipe-preference-skip-flow"));

    expect(onComplete).toHaveBeenCalledWith({
      meal: "Dinner",
      time: "<30 min",
    });
  });

  it("skips an unanswered question without ending the flow", async () => {
    const onComplete = jest.fn();
    const { getByTestId, getByText } = await render(
      <RecipePreferenceFlow onComplete={onComplete} onCancel={jest.fn()} />,
    );

    await fireEvent.press(getByTestId("recipe-preference-skip-question"));

    expect(getByText("How much time?")).toBeTruthy();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("keeps a previous answer when going back, and removes it when skipped", async () => {
    const onComplete = jest.fn();
    const { getByTestId } = await render(
      <RecipePreferenceFlow onComplete={onComplete} onCancel={jest.fn()} />,
    );

    await fireEvent.press(getByTestId("recipe-preference-option-meal-2"));
    await fireEvent.press(getByTestId("recipe-preference-back"));
    expect(getByTestId("recipe-preference-option-meal-2")).toBeChecked();
    await fireEvent.press(getByTestId("recipe-preference-skip-question"));
    await fireEvent.press(getByTestId("recipe-preference-skip-flow"));

    expect(onComplete).toHaveBeenCalledWith({});
  });

  it("accepts trimmed context through the keyboard and submits only once", async () => {
    const dismissKeyboard = jest.spyOn(Keyboard, "dismiss");
    const onComplete = jest.fn();
    const { getByTestId } = await render(
      <RecipePreferenceFlow onComplete={onComplete} onCancel={jest.fn()} />,
    );
    for (let step = 0; step < 5; step += 1) {
      await fireEvent.press(getByTestId("recipe-preference-skip-question"));
    }
    const input = getByTestId("recipe-preference-occasion");
    expect(getByTestId("recipe-preference-occasion-send")).toBeDisabled();
    await fireEvent.changeText(input, "  dinner for two  ");
    await fireEvent(input, "submitEditing");
    await fireEvent.press(getByTestId("recipe-preference-next"));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith({ occasion: "dinner for two" });
    expect(dismissKeyboard.mock.invocationCallOrder[0]).toBeLessThan(
      onComplete.mock.invocationCallOrder[0],
    );
  });

  it("ignores repeated selection while the next question is entering", async () => {
    mockReducedMotion = false;
    jest.useFakeTimers();
    const { getByTestId, getByText } = await render(
      <RecipePreferenceFlow onComplete={jest.fn()} onCancel={jest.fn()} />,
    );
    const dinner = getByTestId("recipe-preference-option-meal-2");
    await fireEvent.press(dinner);
    await fireEvent.press(dinner);
    expect(dinner).toBeDisabled();
    await act(() => jest.advanceTimersByTime(1000));

    expect(getByText("How much time?")).toBeTruthy();
    expect(getByText("Step 2 of 6")).toBeTruthy();
    expect(getByTestId("recipe-preference-option-time-0")).not.toBeDisabled();
  });

  it("cancels during a question transition without completing the flow", async () => {
    mockReducedMotion = false;
    jest.useFakeTimers();
    const onCancel = jest.fn();
    const onComplete = jest.fn();
    const { getByTestId, unmount } = await render(
      <RecipePreferenceFlow onComplete={onComplete} onCancel={onCancel} />,
    );
    await fireEvent.press(getByTestId("recipe-preference-option-meal-2"));
    await fireEvent.press(getByTestId("recipe-preference-cancel"));
    await unmount();
    await act(() => jest.advanceTimersByTime(1000));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });
});
