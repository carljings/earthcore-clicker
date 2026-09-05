import { describe, expect, it } from "vitest";
import { impactShakeStrength, toolFlightLiftLimit, toolImpactProfile, toolMotionAt, toolSwingDuration } from "./scene";
import { interpolateToolJump } from "./tool-yard";

describe("physical tool motion", () => {
  it("launches into a 104 px parabolic arc, completes one turn, then compresses and settles", () => {
    const windup = toolMotionAt(.06);
    const apex = toolMotionAt(.43);
    const beforeApex = toolMotionAt(.33);
    const afterApex = toolMotionAt(.53);
    const impact = toolMotionAt(.76);
    const compression = toolMotionAt(.8);
    const rebound = toolMotionAt(.9);
    const settled = toolMotionAt(1);

    expect(windup.rotation).toBeLessThan(0);
    expect(windup.lift).toBeLessThan(0);
    expect(apex.lift).toBeCloseTo(104);
    expect(beforeApex.lift).toBeLessThan(apex.lift);
    expect(afterApex.lift).toBeCloseTo(beforeApex.lift);
    expect(apex.rotation).toBeGreaterThan(1);
    expect(apex.rotation).toBeLessThan(Math.PI * 2);
    expect(impact.rotation).toBeCloseTo(Math.PI * 2, 5);
    expect(impact.lift).toBeCloseTo(0);
    expect(compression.lift).toBe(0);
    expect(compression.scale).toBeCloseTo(.86);
    expect(impact.scale).toBe(1);
    expect(rebound.lift).toBeGreaterThan(0);
    expect(settled).toEqual({ rotation: 0, lift: 0, scale: 1 });
  });

  it("joins launch, touchdown and rebound without position or scale snaps", () => {
    for (const boundary of [.1, .76, .84, 1]) {
      const before = toolMotionAt(boundary - .000001), after = toolMotionAt(boundary);
      expect(Math.abs(before.lift - after.lift)).toBeLessThan(.001);
      expect(Math.abs(before.scale - after.scale)).toBeLessThan(.001);
      expect(Math.abs(Math.sin(before.rotation - after.rotation))).toBeLessThan(.001);
    }
    let previousRotation = -.16;
    for (let step = 0; step <= 100; step += 1) {
      const motion = toolMotionAt(.1 + .66 * step / 100);
      expect(motion.rotation).toBeGreaterThanOrEqual(previousRotation);
      expect(motion.rotation).toBeLessThanOrEqual(Math.PI * 2);
      previousRotation = motion.rotation;
    }
  });

  it("keeps worker motion smaller and removes spatial movement in reduced motion", () => {
    const worker = toolMotionAt(undefined, .8);
    expect(worker.rotation).toBeGreaterThan(0);
    expect(worker.rotation).toBeLessThan(1);
    expect(worker.lift).toBeGreaterThan(0);
    expect(toolMotionAt(.4, 0, true)).toEqual({ rotation: 0, lift: 0, scale: 1 });
  });

  it("fits a smooth full arc near the top edge while retaining full lift on open ground", () => {
    for (const [fromY, toY] of [[.14, .2], [.2, .14], [.14, .14], [.4, .7]]) {
      const jump = { from: { x: .3, y: fromY }, to: { x: .65, y: toY } }, limit = toolFlightLiftLimit(jump, 600);
      for (let step = 0; step <= 100; step += 1) {
        const progress = .1 + .66 * step / 100, point = interpolateToolJump(jump.from, jump.to, progress);
        expect(point.y * 600 - toolMotionAt(progress, 0, false, "striker", limit).lift).toBeGreaterThanOrEqual(42 - .0001);
      }
      if (fromY === .4) expect(toolMotionAt(.43, 0, false, "striker", limit).lift).toBe(104);
    }
  });

  it("gives heavy tools stronger impact profiles and bounds camera shake", () => {
    const spoon = toolImpactProfile("striker"), breaker = toolImpactProfile("breaker"), extractor = toolImpactProfile("extractor");
    expect(spoon.lift).toBeGreaterThanOrEqual(100);
    expect(spoon.lift).toBeLessThanOrEqual(110);
    expect(spoon.lift).toBeGreaterThan(extractor.lift);
    expect(toolSwingDuration("striker")).toBeGreaterThan(toolSwingDuration("extractor"));
    expect(toolSwingDuration("striker")).toBeGreaterThanOrEqual(.76);
    expect(toolSwingDuration("striker")).toBeLessThanOrEqual(.8);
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
