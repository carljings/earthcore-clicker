import { describe, expect, it } from "vitest";
import { canPurchase } from "./actions";
import { SKILLS } from "./content";
import { costAtLevel, getStats } from "./math";
import { createInitialState } from "./state";

describe("expanded dirt clicker style skill tree", () => {
  it("covers manual, automation, exploration and field-spell progression", () => {
    expect(SKILLS).toHaveLength(48);
    expect(new Set(SKILLS.map((skill) => skill.tag))).toEqual(new Set(["手动树", "自动树", "勘探树", "秘术树"]));
    for (const tag of ["手动树", "自动树", "勘探树", "秘术树"]) expect(SKILLS.filter((skill) => skill.tag === tag)).toHaveLength(12);
  });

  it("ends with one exact ten-billion-dirt mastery point", () => {
    const finalSkill = SKILLS.at(-1)!;
    expect(finalSkill.id).toBe("coreMastery");
    expect(finalSkill.maxLevel).toBe(1);
    expect(costAtLevel(finalSkill.baseCost, finalSkill.scale, 0)).toBe(10_000_000_000);
  });

  it("keeps the ten-billion goal after the first core and behind its prerequisite", () => {
    const state = createInitialState(); state.dirt = 10_000_000_000;
    expect(canPurchase(state, "coreMastery")).toBe(false);
    state.skills.earthSong = 1;
    expect(canPurchase(state, "coreMastery")).toBe(false);
    state.coresReached = 1;
    expect(canPurchase(state, "coreMastery")).toBe(true);
  });

  it("makes new branches affect tools, workers, loot and critical hits", () => {
    const state = createInitialState(); state.workers.crawler = 1; state.workers.badger = 1; state.tools.resonator = 1;
    const before = getStats(state);
    Object.assign(state.skills, { tempo: 1, faultBurst: 1, toolNetwork: 1, badgerBond: 1, cacheHunting: 1, prospectorSpell: 1 });
    const after = getStats(state);
    expect(after.clickDamage).toBeGreaterThan(before.clickDamage);
    expect(after.autoDamage).toBeGreaterThan(before.autoDamage);
    expect(after.findChance).toBeGreaterThan(before.findChance);
    expect(after.cacheChance).toBeGreaterThan(before.cacheChance);
    expect(after.criticalMultiplier).toBeGreaterThan(before.criticalMultiplier);
  });

  it("requires all three production capstones before field spells", () => {
    const state = createInitialState(); state.dirt = 1_000_000;
    expect(canPurchase(state, "commandReserve")).toBe(false);
    Object.assign(state.skills, { manualMastery: 1, autonomousSite: 1, deepCatalogue: 1 });
    expect(canPurchase(state, "commandReserve")).toBe(true);
  });

  it("makes the second half of every branch change real game statistics", () => {
    const state = createInitialState(); state.workers.crawler = 1; state.workers.sporeling = 1; state.workers.golem = 1; state.workers.rootkeeper = 1;
    const before = getStats(state);
    Object.assign(state.skills, { spoonBalance: 2, shovelArc: 2, steadyHands: 2, earthbreaker: 1, sporeTraining: 2, golemAssembly: 2, rootChorus: 2, routePlanning: 2, rareMap: 2, eventCompass: 2, deepVault: 2, bulkSale: 2, magneticHarvest: 1, faultStorm: 1 });
    const after = getStats(state);
    expect(after.clickDamage).toBeGreaterThan(before.clickDamage);
    expect(after.autoDamage).toBeGreaterThan(before.autoDamage);
    expect(after.precisionMultiplier).toBeGreaterThan(before.precisionMultiplier);
    expect(after.findChance).toBeGreaterThan(before.findChance);
    expect(after.cacheChance).toBeGreaterThan(before.cacheChance);
    expect(after.saleMultiplier).toBeGreaterThan(before.saleMultiplier);
    expect(after.dirtMultiplier).toBeGreaterThan(before.dirtMultiplier);
  });
});
