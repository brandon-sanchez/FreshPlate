import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { FieldGroup } from "@/components/ui/field-group";

describe("FieldGroup", () => {
  it("labels its field with a section heading", async () => {
    await render(
      <FieldGroup title="Notes">
        <Text>field</Text>
      </FieldGroup>,
    );
    expect(screen.getByRole("header", { name: "Notes" })).toBeTruthy();
    expect(screen.getByText("field")).toBeTruthy();
  });
});
