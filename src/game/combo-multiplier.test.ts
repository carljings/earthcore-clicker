import { describe, expect, it } from "vitest";
import { getComboMultiplier, getStats } from "./math";
import { createInitialState } from "./state";

describe.each([1, 2] as const)("shared combo multiplier under rules %i", (runRules) => {
  it.each([
    [0, 0, 0, 0, 0, 1],
    [20, 0, 0, 0, 0, 1.36],
    [20, 8, 0, 3, 0, 2.4],
    [20, 8, 5, 3, 0, 2.72],
    [20, 0, 5, 3, 4, 1.84],
    [20, 8, 5, 3, 4, 2.96],
    [40, 8, 5, 3, 4, 3.45]
  ])("keeps combo %s, shovel %s, engineer %s, feedback %s, arc %s at ×%s", (combo, shovel, engineer, feedback, arc, expected) => {
    const state = createInitialState(); state.runRules = runRules; state.combo = combo;
    state.tools.resonator = shovel; state.workers.engineer = engineer; state.skills.combo = feedback; state.skills.shovelArc = arc;
    const before = structuredClone(state), baseline = getStats({ ...state, combo: 0 });
    expect(getComboMultiplier(state)).toBeCloseTo(expected);
    expect(getStats(state).clickDamage).toBeCloseTo(baseline.clickDamage * expected);
    expect(state).toEqual(before);
  });

  it("keeps direct strikes and the reduced team-strike combo contribution separate", () => {
    const state = createInitialState(); state.runRules = runRules;
    state.workers.crawler = 1; state.tools.resonator = 8; state.workers.engineer = 5; state.skills.combo = 3; state.skills.shovelArc = 4;
    const before = getStats(state); state.combo = 20; const after = getStats(state);
    expect(getComboMultiplier(state)).toBeCloseTo(2.96);
    expect(after.teamStrikeDamage).toBeCloseTo(before.teamStrikeDamage * 1.49);
    expect(after.clickDamage - after.teamStrikeDamage).toBeCloseTo((before.clickDamage - before.teamStrikeDamage) * 2.96);
    expect(after.autoDamage).toBe(before.autoDamage);
  });
});
