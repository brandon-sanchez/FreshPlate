import { Platform } from "react-native";
import { tabBarTop } from "@/lib/tab-bar";

afterEach(() => jest.restoreAllMocks());

it.each([
  ["ios", 34, 83],
  ["ios", 0, 49],
  ["android", 34, 106],
  ["android", 0, 84],
] as const)("puts the %s bar's top edge above a %i pt inset", (os, inset, top) => {
  jest.replaceProperty(Platform, "OS", os);
  expect(tabBarTop(inset)).toBe(top);
});
