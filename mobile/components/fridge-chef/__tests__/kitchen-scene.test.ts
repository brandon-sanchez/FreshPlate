import { CHEF_GRID, fitScene } from "@/components/fridge-chef/kitchen-scene";
import { PAN_PLACES, cookingPose, foodInPan, tossPeakAt } from "@/lib/chef-motion";

const FOOD_RADIUS = 60;

it.each([
  ["small iPhone", 375, 667],
  ["small Android phone", 360, 800],
  ["large iPhone", 440, 956],
  ["iPad", 820, 1180],
  ["large iPad", 1024, 1366],
])("changes the food while it is above the screen on a %s", (_name, width, height) => {
  const { scale, top } = fitScene(width, height);
  const peak = tossPeakAt(1);
  PAN_PLACES.forEach((place, index) => {
    const { y } = foodInPan(peak, cookingPose(peak), place, index);
    const lowestEdge =
      top + (CHEF_GRID.y + (y + FOOD_RADIUS * place.size) * CHEF_GRID.scale) * scale;
    expect(lowestEdge).toBeLessThan(0);
  });
});
