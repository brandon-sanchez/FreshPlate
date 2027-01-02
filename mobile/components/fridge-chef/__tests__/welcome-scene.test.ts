import { COUNTER_TOP } from "@/components/fridge-chef/kitchen-scene";
import { fitWelcomeScene } from "@/components/fridge-chef/welcome-scene";

const DOME_ABOVE_COUNTER = 275;

it.each([
  ["small iPhone", 375, 667, 330, 20],
  ["small iPhone with large text", 375, 667, 220, 20],
  ["iPhone", 390, 844, 500, 47],
  ["iPad", 820, 1180, 820, 24],
])("keeps the lifted dome below the status bar on a %s", (_name, width, height, front, inset) => {
  const { scale, top } = fitWelcomeScene(width, height, front, inset);
  expect(scale).toBeGreaterThan(0.6);
  expect(top + (COUNTER_TOP - DOME_ABOVE_COUNTER) * scale).toBeGreaterThanOrEqual(inset);
});

it("leaves out the shelf when it would reach the status bar", () => {
  expect(fitWelcomeScene(390, 844, 500, 47).bare).toBe(false);
  expect(fitWelcomeScene(375, 667, 330, 20).bare).toBe(true);
});
