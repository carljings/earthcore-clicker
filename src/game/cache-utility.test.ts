import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "./content";
import { blockHealth, canExtendFindBoost, getStats } from "./math";
import { advanceTime, calibrateCache, openCache, storeTreasure } from "./simulation";
import { createInitialState } from "./state";

function cacheState(slots = 10) {
  const state = createInitialState(); state.layerIndex = 5; state.blockHealth = blockHealth(LAYERS[5], 0); state.sealedCaches = 2;
  for (const item of TREASURES.slice(0, slots)) storeTreasure(state, item);
  return state;
}

function cappedFindState(permanent = false) {
  const state = cacheState(); state.tools.scanner = 12; state.workers.surveyor = 16; state.workers.engineer = permanent ? 16 : 11;
  if (permanent) state.research.geology = 2;
  else { state.activeEvent = "重力潮汐"; state.eventSeconds = 60; }
  return state;
}

describe("caches retain their value when rewards cannot take effect", () => {
  it("retains the second cache after a perfect calibration already covers a later good result", () => {
    const state = cacheState(); calibrateCache(state, .9, () => 0); advanceTime(state, 2, () => .99, []);
    expect(state.boosts.damage).toBe(88); expect(state.boosts.find).toBe(88);
    const before = structuredClone(state), message = calibrateCache(state, .65, () => 0);
    expect(state).toEqual(before); expect(message).toContain("宝箱已保留");
  });

  it.each([.65, .9])("retains score %s with no items, no damage extension and permanently capped find", (score) => {
    const state = cappedFindState(true); state.boosts.damage = 120;
    expect(getStats(state).findChance).toBe(.92); const before = structuredClone(state);
    expect(calibrateCache(state, score, () => 0)).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it.each([60, 75])("retains a good cache if gravity lasts %s seconds and covers the added window", (eventSeconds) => {
    const state = cappedFindState(); state.eventSeconds = eventSeconds; state.boosts.find = 30;
    const before = structuredClone(state);
    expect(calibrateCache(state, .65, () => 0)).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it.each([10, 45])("extends find when gravity ends at %s seconds, before or inside the added window", (eventSeconds) => {
    const state = cappedFindState(); state.eventSeconds = eventSeconds; state.boosts.find = 30;
    calibrateCache(state, .65, () => 0);
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1); expect(state.boosts.find).toBe(60);
  });

  it("consumes a perfect cache for an effective damage extension alone", () => {
    const state = cappedFindState(true); state.boosts.damage = 88; state.boosts.find = 120;
    calibrateCache(state, .9, () => 0);
    expect(state.boosts.damage).toBe(90); expect(state.boosts.find).toBe(120);
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1);
  });

  it("consumes a perfect cache for a useful find extension alone", () => {
    const state = cappedFindState(); state.boosts.damage = 120; state.boosts.find = 30; state.eventSeconds = 70;
    calibrateCache(state, .9, () => 0);
    expect(state.boosts.damage).toBe(120); expect(state.boosts.find).toBe(90);
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1);
  });

  it("still consumes once when one perfect item fits even though neither boost extends", () => {
    const state = cacheState(9); state.boosts.damage = 120; state.boosts.find = 110;
    const rolls = [.9, 0, .7, 0], beforeCount = getStats(state).inventoryCount;
    expect(calibrateCache(state, .9, () => rolls.shift()!)).toContain("1 件宝物未收入");
    expect(getStats(state).inventoryCount).toBe(beforeCount + 1);
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1);
  });

  it("keeps the low-score dirt fallback useful despite a full bag and long boosts", () => {
    const state = cacheState(); state.boosts.damage = 120; state.boosts.find = 110;
    calibrateCache(state, .2, () => 0);
    expect(state.dirt).toBeGreaterThan(0); expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1);
  });

  it.each([60, 99.2])("retains a power cache already covered by %s seconds of damage boost", (seconds) => {
    const state = cacheState(); state.boosts.damage = seconds; const before = structuredClone(state);
    expect(openCache(state, "power")).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it("still consumes a power cache when it can extend the existing boost", () => {
    const state = cacheState(); state.boosts.damage = 59.9;
    openCache(state, "power");
    expect(state.boosts.damage).toBe(60); expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1);
  });
});

describe("find boost extension windows", () => {
  it.each([[10, true], [30, true], [45, true], [59.999, true], [60, false], [75, false]])("evaluates only the added 30–60 seconds with gravity ending at %s", (eventSeconds, expected) => {
    const state = cappedFindState(); state.boosts.find = 30; state.eventSeconds = eventSeconds as number;
    const before = structuredClone(state);
    expect(canExtendFindBoost(state, 60)).toBe(expected); expect(state).toEqual(before);
  });

  it("clears the existing boost only for comparison and still recognizes an uncapped extension", () => {
    const state = cacheState(); state.boosts.find = 30; const before = structuredClone(state);
    expect(canExtendFindBoost(state, 60)).toBe(true); expect(state).toEqual(before);
  });

  it("does not claim value for a shorter or equal timer, a permanent cap or a completed run", () => {
    const state = cacheState(); state.boosts.find = 60;
    expect(canExtendFindBoost(state, 59)).toBe(false); expect(canExtendFindBoost(state, 60)).toBe(false);
    expect(canExtendFindBoost(cappedFindState(true), 90)).toBe(false);
    state.layerIndex = LAYERS.length; expect(canExtendFindBoost(state, 90)).toBe(false);
  });
});
