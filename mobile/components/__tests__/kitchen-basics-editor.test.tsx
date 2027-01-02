import React from "react";
import { fireEvent, render } from "@testing-library/react-native";

const mockAdd = jest.fn();
const mockRemove = jest.fn();
const mockBasics = {
  current: { data: [] as { id: string; name: string }[] | undefined, isError: false },
};

const mockStock = { current: [] as { name: string }[] };

jest.mock("@expo/vector-icons/Feather", () => () => null);
jest.mock("@/hooks/useFoodStock", () => ({
  useFoodStock: () => ({ data: mockStock.current }),
}));
jest.mock("@/hooks/useKitchenBasics", () => ({
  MAX_KITCHEN_BASICS: 3,
  MAX_KITCHEN_BASIC_NAME_LENGTH: 40,
  useKitchenBasics: () => mockBasics.current,
  useAddKitchenBasic: () => ({ mutate: mockAdd, isPending: false }),
  useRemoveKitchenBasic: () => ({ mutate: mockRemove, isPending: false }),
}));

import KitchenBasicsEditor from "@/components/kitchen-basics-editor";

const SALT = { id: "b1", name: "Salt" };
const OIL = { id: "b2", name: "Olive oil" };

describe("KitchenBasicsEditor", () => {
  beforeEach(() => {
    mockAdd.mockReset();
    mockRemove.mockReset();
    mockBasics.current = { data: [SALT, OIL], isError: false };
    mockStock.current = [];
  });

  it("says cooking deducts a basic the kitchen also stocks as a food", async () => {
    mockStock.current = [{ name: "olive  oil" }, { name: "Rice" }];
    const screen = await render(<KitchenBasicsEditor />);

    expect(
      screen.getByText("Olive oil is in your kitchen, so cooking deducts it like any food."),
    ).toBeTruthy();
  });

  it("names every stocked basic in one note", async () => {
    mockStock.current = [{ name: "Salt" }, { name: "Olive oil" }];
    const screen = await render(<KitchenBasicsEditor />);

    expect(
      screen.getByText("Salt and Olive oil are in your kitchen, so cooking deducts them like any food."),
    ).toBeTruthy();
  });

  it("adds no note when no basic is stocked", async () => {
    const screen = await render(<KitchenBasicsEditor />);

    expect(screen.queryByText(/in your kitchen/)).toBeNull();
  });

  it("lists each basic as a removable pill", async () => {
    const screen = await render(<KitchenBasicsEditor />);

    expect(screen.getByText("Salt")).toBeTruthy();
    expect(screen.getByText("Olive oil")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Remove Salt"));
    expect(mockRemove).toHaveBeenCalledWith(SALT);
  });

  it("adds a typed basic and clears the field", async () => {
    mockAdd.mockImplementation((_name, options) => options.onSuccess());
    const screen = await render(<KitchenBasicsEditor />);
    const field = screen.getByLabelText("New kitchen basic");

    await fireEvent.changeText(field, "Butter");
    await fireEvent.press(screen.getByLabelText("Add kitchen basic"));

    expect(mockAdd).toHaveBeenCalledWith("Butter", expect.anything());
    expect(field.props.value).toBe("");
  });

  it("ignores a blank name", async () => {
    const screen = await render(<KitchenBasicsEditor />);

    await fireEvent.changeText(screen.getByLabelText("New kitchen basic"), "   ");
    await fireEvent(screen.getByLabelText("New kitchen basic"), "submitEditing");

    expect(mockAdd).not.toHaveBeenCalled();
  });

  it("tells its parent when the add field gains and loses focus", async () => {
    const onInputFocus = jest.fn();
    const onInputBlur = jest.fn();
    const screen = await render(
      <KitchenBasicsEditor onInputFocus={onInputFocus} onInputBlur={onInputBlur} />,
    );
    const field = screen.getByLabelText("New kitchen basic");

    await fireEvent(field, "focus");
    expect(onInputFocus).toHaveBeenCalledTimes(1);
    await fireEvent(field, "blur");
    expect(onInputBlur).toHaveBeenCalledTimes(1);
  });

  it("stops offering to add once the list is full", async () => {
    mockBasics.current = { data: [SALT, OIL, { id: "b3", name: "Water" }], isError: false };
    const screen = await render(<KitchenBasicsEditor />);

    expect(screen.queryByLabelText("New kitchen basic")).toBeNull();
    expect(screen.getByText("Remove one to add another.")).toBeTruthy();
  });

  it("says when the list can't load", async () => {
    mockBasics.current = { data: undefined, isError: true };
    const screen = await render(<KitchenBasicsEditor />);

    expect(screen.getByText("Couldn't load your basics.")).toBeTruthy();
  });
});
