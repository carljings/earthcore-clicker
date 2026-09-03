import { describe, expect, it } from "vitest";
import { positiveModulo, workerGaitPhase, workerSpawnPoint, workerWalkPose } from "./scene";

describe("crew walking motion", () => {
  it("follows a curved route instead of sliding on a straight line", () => {
    const pose = workerWalkPose({ x: .1, y: .2 }, { x: .8, y: .7 }, .5, false, .3, 0);
    expect(pose.x).not.toBeCloseTo(.45, 3);
    expect(pose.y).not.toBeCloseTo(.45, 3);
    expect(Math.abs(pose.step)).toBeGreaterThan(.2);
  });

  it("faces the tool outbound and turns toward home on the return trip", () => {
    const home = { x: .1, y: .4 }, target = { x: .8, y: .4 };
    expect(workerWalkPose(home, target, .4, false, .2, 1).facing).toBe(1);
    expect(workerWalkPose(home, target, .4, true, .2, 1).facing).toBe(-1);
  });

  it("keeps the first-frame worker target valid when animation time is slightly negative", () => {
    expect(positiveModulo(-3, 14)).toBe(11);
    expect(positiveModulo(17, 14)).toBe(3);
  });

  it("ties gait phase to distance traveled instead of elapsed idle time", () => {
    expect(workerGaitPhase(.4, .5, 0)).toBe(workerGaitPhase(.4, .5, 0));
    expect(workerGaitPhase(.5, .5, 0)).not.toBe(workerGaitPhase(.4, .5, 0));
    expect(workerGaitPhase(.4, 0, 0)).toBe(0);
  });

  it("brings newly hired crawlers in from a bottom staging area instead of spawning on a tool", () => {
    expect(workerSpawnPoint(0).y).toBeGreaterThan(.88);
    expect(workerSpawnPoint(0).x).toBeGreaterThan(.35);
    expect(workerSpawnPoint(2)).not.toEqual(workerSpawnPoint(0));
  });
});
