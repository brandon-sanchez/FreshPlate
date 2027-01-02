import {
  INTRO_S,
  LOOP_S,
  TOSS_S,
  cookingPose,
  foodInPan,
  PAN_PLACES,
} from "@/lib/chef-motion";
import {
  PLATE,
  SERVE_S,
  nextServeAt,
  plateShape,
  servingPose,
  thrownFood,
} from "@/lib/serve-motion";

const GRID = { x: 84, y: 226, scale: 0.53 };
const PHOTO = { x: 24, y: 236, width: 342, height: 136, corner: 24 };
const FRAME = 1 / 60;

describe("serve motion", () => {
  it("waits for the chef to pop up", () => {
    expect(nextServeAt(0.3)).toBe(INTRO_S);
  });

  it("never starts while food is in the air", () => {
    for (let t = INTRO_S; t < INTRO_S + LOOP_S * 2; t += 0.05) {
      const start = nextServeAt(t);
      expect(start).toBeGreaterThanOrEqual(t);
      expect(start - t).toBeLessThan(TOSS_S.lands - TOSS_S.leaves + 0.6);
      const loop = (start - INTRO_S) % LOOP_S;
      expect(loop > TOSS_S.leaves && loop < TOSS_S.lands).toBe(false);
    }
  });

  it("picks the pose up where the cooking left it", () => {
    const t = INTRO_S + 1;
    expect(servingPose(t, 0)).toMatchObject({
      pan: cookingPose(t).pan,
      spatula: cookingPose(t).spatula,
    });
  });

  it("throws each food from where it lay in the pan", () => {
    const t = INTRO_S + 0.1;
    const pose = servingPose(t, SERVE_S.leaves);
    PAN_PLACES.forEach((place, index) => {
      const inPan = foodInPan(t, pose, place, index);
      const thrown = thrownFood(
        SERVE_S.leaves,
        index,
        plateShape(SERVE_S.leaves, PHOTO),
        GRID,
      );
      expect(Math.abs(thrown.x - (GRID.x + GRID.scale * inPan.x))).toBeLessThan(6);
      expect(Math.abs(thrown.y - (GRID.y + GRID.scale * inPan.y))).toBeLessThan(6);
    });
  });

  it("lands every food on the plate", () => {
    const f = SERVE_S.grows - 0.15;
    const plate = plateShape(f, PHOTO);
    PAN_PLACES.forEach((_, index) => {
      const food = thrownFood(f, index, plate, GRID);
      expect(food.arrived).toBe(true);
      expect(Math.abs(food.x - PLATE.x)).toBeLessThan(PLATE.radius);
      expect(Math.abs(food.y - PLATE.y)).toBeLessThan(PLATE.radius / 2);
    });
  });

  it("grows the plate into the card's photo without a jump", () => {
    let last = plateShape(0, PHOTO);
    for (let f = FRAME; f <= SERVE_S.done; f += FRAME) {
      const next = plateShape(f, PHOTO);
      expect(Math.abs(next.centerX - last.centerX)).toBeLessThan(20);
      expect(Math.abs(next.width - last.width)).toBeLessThan(20);
      last = next;
    }
    expect(last).toMatchObject({
      centerX: PHOTO.x + PHOTO.width / 2,
      centerY: PHOTO.y + PHOTO.height / 2,
      width: PHOTO.width,
      height: PHOTO.height,
      cornerX: PHOTO.corner,
      cornerY: PHOTO.corner,
    });
  });
});
