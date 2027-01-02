import React from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import type { UseQueryResult } from "@tanstack/react-query";
import GeneratedPhoto from "@/components/generated-photo";
import type { ImageResult } from "@/types/images";

jest.mock("@/hooks/useReducedMotion", () => ({
  useReducedMotion: () => false,
}));

const unavailable: ImageResult = {
  status: "unavailable",
  image_key: "ingredient:kiwi",
  url: null,
  expires_at: null,
  reason: "disabled",
};

function query(
  state: Partial<UseQueryResult<ImageResult>>,
): UseQueryResult<ImageResult> {
  return {
    data: undefined,
    isEnabled: true,
    isLoading: false,
    refetch: jest.fn(),
    ...state,
  } as unknown as UseQueryResult<ImageResult>;
}

function photo(image: UseQueryResult<ImageResult>) {
  return (
    <GeneratedPhoto
      image={image}
      placeholder={<Text>leaf</Text>}
      testIDPrefix="photo"
    />
  );
}

const opacityOf = (testID: string) =>
  StyleSheet.flatten(
    screen.getByTestId(testID, { includeHiddenElements: true }).props.style,
  ).opacity ?? 1;

afterEach(() => jest.restoreAllMocks());

it("shows the placeholder fully opaque once loading ends mid-pulse", async () => {
  const pulsed: Animated.Value[] = [];
  const timing = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => {
    pulsed.push(value as Animated.Value);
    return timing(value, config);
  });

  const view = await render(photo(query({ isLoading: true })));
  expect(pulsed.length).toBeGreaterThan(0);

  const settled = query({ data: unavailable });
  await view.rerender(photo(settled));
  // A native-driven animation reports its stop asynchronously, with the
  // opacity it stopped at, which can land after the placeholder settles.
  await act(() => {
    for (const value of pulsed) value.setValue(0.45);
  });
  await view.rerender(photo(settled));

  expect(opacityOf("photo-placeholder")).toBe(1);
});
