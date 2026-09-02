import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "./content";
import { toggleEquippedTreasure } from "./actions";
import { blockHealth, comboFeedbackTier, costAtLevel, formatNumber, getStats, researchCost } from "./math";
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

  it("adds independent automatic power for the rock badger helper", () => {
    const state = createInitialState();
    const before = getStats(state).autoDamage;
    state.workers.badger = 1;
    expect(getStats(state).autoDamage).toBeGreaterThan(before);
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

  it("ships four treasure rarities in every layer", () => {
    expect(TREASURES).toHaveLength(28);
    for (let layer = 0; layer < LAYERS.length; layer += 1) {
      expect(TREASURES.filter((item) => item.minLayer === layer)).toHaveLength(4);
    }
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
