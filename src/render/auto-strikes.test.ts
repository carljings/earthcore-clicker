import { describe, expect, it } from "vitest";
import { summarizeAutoStrikes } from "./scene";

describe("visible automatic strike targets", () => {
  it("returns no target while all contributing workers are walking", () => {
    const targets = summarizeAutoStrikes([
      { contribution: 3.6, duty: .3, poses: [{ target: { x: .2, y: .2 }, striking: 0 }] }
    ], 1_000, 700);
    expect(targets).toEqual([]);
  });

  it("keeps simultaneous workers on separate terrain tiles with duty-cycle compensation", () => {
    const targets = summarizeAutoStrikes([
      { contribution: 3.6, duty: .25, poses: [{ target: { x: .2, y: .2 }, striking: .8 }] },
      { contribution: 12, duty: .5, poses: [{ target: { x: .8, y: .7 }, striking: .6 }] }
    ], 1_000, 700);
    expect(targets).toHaveLength(2);
    expect(new Set(targets.map((target) => target.tileIndex)).size).toBe(2);
    expect(targets.every((target) => target.weight > 0)).toBe(true);
  });

  it("preserves one displayed unit of average DPS across a complete walk-strike cycle", () => {
    let accumulated = 0;
    for (let frame = 0; frame < 100; frame += 1) {
      const targets = summarizeAutoStrikes([
        { contribution: 3.6, duty: .25, poses: [{ target: { x: .4, y: .5 }, striking: frame < 25 ? 1 : 0 }] }
      ], 1_000, 700);
      accumulated += targets.reduce((sum, target) => sum + target.weight, 0);
    }
    expect(accumulated / 100).toBeCloseTo(1, 6);
  });
});
