import { describe, expect, it } from "vitest";
import { toolMotionAt } from "./scene";

describe("physical tool motion", () => {
  it("moves through windup, full swing, impact and rebound before settling", () => {
    const windup = toolMotionAt(.1);
    const apex = toolMotionAt(.4);
    const impact = toolMotionAt(.68);
    const impactHold = toolMotionAt(.75);
    const rebound = toolMotionAt(.9);
    const settled = toolMotionAt(1);

    expect(windup.rotation).toBeLessThan(0);
    expect(windup.lift).toBeLessThan(0);
    expect(apex.lift).toBeGreaterThan(20);
    expect(apex.rotation).toBeGreaterThan(1);
    expect(impact.rotation).toBeCloseTo(Math.PI * 2);
    expect(impact.lift).toBeCloseTo(0);
    expect(impactHold.lift).toBe(0);
    expect(impactHold.scale).toBeLessThan(.9);
    expect(impact.scale).toBeLessThan(.9);
    expect(rebound.lift).toBeGreaterThan(0);
    expect(settled).toEqual({ rotation: 0, lift: 0, scale: 1 });
  });

  it("keeps worker motion smaller and removes spatial movement in reduced motion", () => {
    const worker = toolMotionAt(undefined, .8);
    expect(worker.rotation).toBeGreaterThan(0);
    expect(worker.rotation).toBeLessThan(1);
    expect(worker.lift).toBeGreaterThan(0);
    expect(toolMotionAt(.4, 0, true)).toEqual({ rotation: 0, lift: 0, scale: 1 });
  });
});
