import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES, TREASURE_TIER_CHANCES } from "./content";
import { toggleEquippedTreasure } from "./actions";
import { blockHealth, comboFeedbackTier, costAtLevel, formatNumber, getInventoryCapacity, getStats, researchCost } from "./math";
import { createInitialState } from "./state";

describe("game math", () => {
  it("scales purchase and repeatable research costs", () => {
    expect(costAtLevel(100, 1.5, 2)).toBe(225);
    expect(researchCost("drive", 2)).toBeGreaterThan(researchCost("drive", 1));
  });

  it("makes later rocks tougher", () => {
    expect(blockHealth(LAYERS[0], 4)).toBeGreaterThan(blockHealth(LAYERS[0], 0));
    expect(blockHealth(LAYERS[0], LAYERS[0].blocks - 1)).toBeGreaterThan(blockHealth(LAYERS[0], LAYERS[0].blocks - 2) * 1.5);
  });

  it("combines tools, workers and skill branches into distinct stats", () => {
    const state = createInitialState();
    const base = getStats(state);
    state.tools.striker = 1;
    state.workers.crawler = 1;
    state.skills.fortune = 1;
    const improved = getStats(state);
    expect(improved.clickDamage).toBeGreaterThan(base.clickDamage);
    expect(improved.autoDamage).toBeGreaterThan(0);
    expect(improved.findChance).toBeGreaterThan(base.findChance);
  });

  it("counts the starter spoon once in tool networking, regardless of quantity", () => {
    const state = createInitialState(); state.workers.crawler = 1; state.skills.toolNetwork = 4;
    const base = getStats(state).autoDamage;
    state.tools.striker = 20; expect(getStats(state).autoDamage).toBeCloseTo(base);
    state.tools.resonator = 1; expect(getStats(state).autoDamage / base).toBeCloseTo(1.2 / 1.1);
    Object.assign(state.tools, { scanner: 1, breaker: 1, capacitor: 1, extractor: 1 });
    expect(getStats(state).autoDamage / base).toBeCloseTo(1.6 / 1.1);
  });

  it("adds independent automatic power for the rock badger helper", () => {
    const state = createInitialState();
    const before = getStats(state).autoDamage;
    state.workers.badger = 1;
    expect(getStats(state).autoDamage).toBeGreaterThan(before);
    expect(getStats(state).autoDamage).toBeCloseTo(260);
    state.runRules = 1;
    expect(getStats(state).autoDamage).toBeCloseTo(5.2);
  });

  it("formats resource values readably", () => {
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(1200)).toBe("1.2K");
  });

  it("raises satisfying feedback at stable combo thresholds", () => {
    expect(comboFeedbackTier(0)).toBe(0);
    expect(comboFeedbackTier(5)).toBe(1);
    expect(comboFeedbackTier(12)).toBe(2);
    expect(comboFeedbackTier(20)).toBe(3);
    expect(comboFeedbackTier(Number.NaN)).toBe(0);
  });

  it("ships forty-two tiered treasures with lower odds and higher values at higher levels", () => {
    expect(TREASURES).toHaveLength(42);
    expect(TREASURE_TIER_CHANCES.reduce((sum, chance) => sum + chance, 0)).toBeCloseTo(1);
    expect([...TREASURE_TIER_CHANCES].sort((left, right) => right - left)).toEqual([...TREASURE_TIER_CHANCES]);
    for (let layer = 0; layer < LAYERS.length; layer += 1) {
      const items = TREASURES.filter((item) => item.minLayer === layer); expect(items).toHaveLength(6);
      expect([1, 2, 3, 4].map((tier) => items.filter((item) => item.tier === tier).length)).toEqual([2, 2, 1, 1]);
      for (let tier = 1; tier < 4; tier += 1) expect(Math.min(...items.filter((item) => item.tier === tier + 1).map((item) => item.value))).toBeGreaterThan(Math.max(...items.filter((item) => item.tier === tier).map((item) => item.value)));
    }
  });

  it("grows backpack slots through appraisal and deep vault skills", () => {
    const state = createInitialState(); expect(getInventoryCapacity(state)).toBe(10);
    state.skills.appraisal = 6; state.skills.deepVault = 3;
    expect(getInventoryCapacity(state)).toBe(43);
  });

  it("turns discovered treasures into permanent collection bonuses", () => {
    const state = createInitialState();
    const before = getStats(state).clickDamage;
    state.discoveries.push("amber");
    expect(getStats(state).clickDamage).toBeGreaterThan(before);
    expect(TREASURES.every((item) => item.effectText.length > 0)).toBe(true);
  });

  it("doubles a treasure passive while it occupies a display slot", () => {
    const state = createInitialState(); state.discoveries.push("amber");
    const discovered = getStats(state).clickDamage;
    expect(toggleEquippedTreasure(state, "amber")).toBe(true);
    expect(getStats(state).clickDamage).toBeGreaterThan(discovered);
    for (const id of ["fossil", "quartz", "spinel"] as const) { state.discoveries.push(id); toggleEquippedTreasure(state, id); }
    expect(state.equipped).toHaveLength(3);
    expect(state.equipped).not.toContain("amber");
  });
});
