import { describe, expect, it } from "vitest";
import { impactShakeStrength, toolImpactProfile, toolMotionAt } from "./scene";

describe("physical tool motion", () => {
  it("moves through windup, full swing, impact and rebound before settling", () => {
    const windup = toolMotionAt(.05);
    const apex = toolMotionAt(.4);
    const impact = toolMotionAt(.68);
    const impactHold = toolMotionAt(.75);
    const rebound = toolMotionAt(.9);
    const settled = toolMotionAt(1);

    expect(windup.rotation).toBeLessThan(0);
    expect(windup.lift).toBeLessThan(0);
    expect(apex.lift).toBeGreaterThan(6);
    expect(apex.lift).toBeLessThan(18);
    expect(apex.rotation).toBeGreaterThan(1);
    expect(impact.rotation).toBeGreaterThan(Math.PI * 2);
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

  it("gives heavy tools stronger impact profiles and bounds camera shake", () => {
    const spoon = toolImpactProfile("striker"), breaker = toolImpactProfile("breaker"), extractor = toolImpactProfile("extractor");
    expect(spoon.lift).toBeGreaterThanOrEqual(10);
    expect(spoon.lift).toBeLessThanOrEqual(16);
    expect(breaker.shake).toBeGreaterThan(spoon.shake);
    expect(extractor.shake).toBeGreaterThan(spoon.shake);
    expect(new Set([spoon.lift, breaker.lift, extractor.lift]).size).toBe(3);
    expect(impactShakeStrength(.05, 1, 0, false, false)).toBe(0);
    expect(impactShakeStrength(.08, 1, 0, false, false)).toBeGreaterThan(0);
    expect(impactShakeStrength(.08, 1, 20, true, false)).toBeGreaterThan(impactShakeStrength(.08, 1, 0, false, false));
    expect(impactShakeStrength(.25, 1, 20, true, false)).toBe(0);
    expect(impactShakeStrength(.08, 2, 20, true, true)).toBe(0);
  });
});
