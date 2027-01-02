import { INTRO_S } from "@/lib/chef-motion";
import { FAIL_S, failingPose, fallingLeaf } from "@/lib/fail-motion";
import { servingPose } from "@/lib/serve-motion";

const START = INTRO_S + 1;
const FRAME = 1 / 60;
const poseAt = (f: number) => failingPose(START + f, f);

describe("fail motion", () => {
  it("starts like the finish, so the cooking carries on into it", () => {
    expect(poseAt(0).pan).toEqual(servingPose(START, 0).pan);
  });

  it("watches for the food, checks the pan, then looks sorry", () => {
    expect(poseAt(1).face).toBe("up");
    expect(poseAt(2).face).toBe("down");
    expect(poseAt(4).face).toBe("sad");
  });

  it("never jumps from one frame to the next after the throw", () => {
    for (let f = 1; f < 6; f += FRAME) {
      const before = poseAt(f - FRAME);
      const now = poseAt(f);
      expect(Math.abs(now.bob - before.bob)).toBeLessThan(2);
      expect(Math.abs(now.spatula.y - before.spatula.y)).toBeLessThan(6);
      expect(Math.abs(now.pan.y - before.pan.y)).toBeLessThan(6);
    }
  });

  it("drops one leaf from above the screen onto the hat", () => {
    expect(fallingLeaf(FAIL_S.leafFalls - 0.1, 0).shown).toBe(false);
    expect(fallingLeaf(FAIL_S.leafFalls + FRAME, 0).y).toBeLessThan(-30);
    expect(fallingLeaf(10, 0)).toMatchObject({ x: 224, y: 236 });
  });
});
