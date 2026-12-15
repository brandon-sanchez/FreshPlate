import { Droplet, Leaf, Snowflake } from "lucide-react-native";

import { categoryIcon } from "../category-icon";

describe("categoryIcon", () => {
  it("maps stored category names to Lucide icons", () => {
    expect(categoryIcon("tint")).toBe(Droplet);
    expect(categoryIcon("snowflake-o")).toBe(Snowflake);
  });

  it("falls back to the leaf for missing or unknown names", () => {
    expect(categoryIcon(null)).toBe(Leaf);
    expect(categoryIcon(undefined)).toBe(Leaf);
    expect(categoryIcon("rocket")).toBe(Leaf);
  });
});
