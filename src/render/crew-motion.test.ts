import { describe, expect, it } from "vitest";
import { badgerSpawnPoint, continuousCrewRetarget, positiveModulo, workerGaitPhase, workerSpawnPoint, workerWalkPose } from "./scene";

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

  it("uses the badger's current position when retargeting instead of returning to the edge", () => {
    const position = { x: .62, y: .5 }, tools = [
      { id: "used", kind: "striker" as const, index: 0, x: .2, y: .2, angle: 0, power: 1, hitRadius: .06 },
      { id: "near", kind: "resonator" as const, index: 0, x: .66, y: .54, angle: 0, power: 1, hitRadius: .06 },
      { id: "far", kind: "scanner" as const, index: 0, x: .9, y: .8, angle: 0, power: 1, hitRadius: .06 }
    ];
    const route = continuousCrewRetarget(position, tools, "used");
    expect(badgerSpawnPoint(1).x).toBeGreaterThan(.9);
    expect(route?.from).toEqual(position);
    expect(route?.targetId).toBe("near");
    expect(route?.from).not.toEqual(badgerSpawnPoint(1));
    const followingRoute = continuousCrewRetarget(route!.targetPoint, tools, route!.targetId);
    expect(followingRoute?.from).toEqual(route?.targetPoint);
    expect(followingRoute?.targetId).not.toBe(route?.targetId);
  });
});
