import { Text } from "react-native";
import { router, Stack } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import AppTabs from "@/components/app-tabs";
import FirstVisit from "@/components/first-visit";

const tab = (name: string) =>
  function TestScreen() {
    return (
      <FirstVisit>
        <Text>{name}</Text>
      </FirstVisit>
    );
  };
const shown = (name: string) =>
  screen.queryByText(name, { includeHiddenElements: true }) !== null;

it("opens a tab's screen on its first visit and keeps it after", async () => {
  const app = await renderRouter(
    {
      _layout: () => <Stack />,
      "(tabs)/_layout": AppTabs,
      "(tabs)/index": tab("Home screen"),
      "(tabs)/inventory": tab("Inventory screen"),
      "(tabs)/recipes": tab("Recipes screen"),
      "(tabs)/profile": tab("Profile screen"),
    },
    { initialUrl: "/" },
  );
  expect(shown("Home screen")).toBe(true);
  expect(shown("Recipes screen")).toBe(false);

  await act(() => router.push("/recipes"));
  expect(app.getPathname()).toBe("/recipes");
  expect(shown("Recipes screen")).toBe(true);

  await act(() => router.push("/"));
  expect(shown("Recipes screen")).toBe(true);
  expect(shown("Inventory screen")).toBe(false);
});
