import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "./content";
import { blockHealth, getStats } from "./math";
import { calibrateCache, manualDrill, resolveEvent } from "./simulation";
import { createInitialState } from "./state";
import { createTerrain, terrainRemainingHealth } from "./terrain";
import type { GameState, RunRules } from "./types";

function magneticField(runRules: RunRules): GameState {
  const state = createInitialState(0); state.runRules = runRules; state.layerIndex = 3;
  state.blockHealth = blockHealth(LAYERS[3], 0, runRules); state.terrain = createTerrain(runRules);
  state.activeEvent = "磁暴前兆"; state.eventSeconds = 18;
  return state;
}

function fillBackpack(state: GameState, slots = 10): void {
  for (const item of TREASURES.filter((item) => item.id !== "fossil" && item.minLayer < 6).slice(0, slots)) {
    state.inventory[item.id] = 1; state.discoveries.push(item.id);
  }
}

describe.each([1, 2] as const)("magnetic strikes under rules %i", (runRules) => {
  it.each([false, true])("limits the final damage to the struck tile, including critical: %s", (critical) => {
    const state = magneticField(runRules); state.terrain[0] = { stage: 3, health: 1 };
    const chapterHealth = state.blockHealth, fieldHealth = terrainRemainingHealth(state.terrain, runRules);
    expect(manualDrill(state, () => critical ? 0 : .9, 1, 0)).toBe(1);
    expect(chapterHealth - state.blockHealth).toBe(1);
    expect(fieldHealth - terrainRemainingHealth(state.terrain, runRules)).toBe(1);
    expect(state.terrain[0]).toEqual({ stage: 4, health: 0 });
  });

  it.each([false, true])("keeps the full magnetic multiplier when the tile has room, critical: %s", (critical) => {
    const state = magneticField(runRules), stats = getStats(state);
    const damage = stats.clickDamage * 2 * (critical ? stats.criticalMultiplier : 1);
    expect(manualDrill(state, () => critical ? 0 : .9, 1, 0)).toBe(damage);
  });

  it("keeps ordinary tile limits without a magnetic event", () => {
    const state = magneticField(runRules); state.activeEvent = null; state.eventSeconds = 0;
    state.terrain[0] = { stage: 3, health: 1 };
    expect(manualDrill(state, () => .9, 1, 0)).toBe(1);
  });

  it("keeps waiting work independent of an exhausted field tile", () => {
    const state = magneticField(runRules); state.awaitingDescent = true;
    state.blockIndex = LAYERS[3].blocks - 1; state.blockHealth = Math.ceil(blockHealth(LAYERS[3], state.blockIndex, runRules) * 1.25);
    state.terrain[0] = { stage: 4, health: 0 };
    expect(manualDrill(state, () => .9, 1, 0)).toBe(getStats(magneticField(runRules)).clickDamage * 2);
    expect(state.terrain[0]).toEqual({ stage: 4, health: 0 });
  });
});

describe("securing event samples", () => {
  it("keeps the event and all state when a new sample cannot fit, allowing a later retry", () => {
    const state = createInitialState(0); state.layerIndex = 1; state.activeEvent = "化石富集"; state.eventSeconds = 12.5;
    fillBackpack(state); const before = structuredClone(state);
    expect(resolveEvent(state, "secure")).toContain("事件保留"); expect(state).toEqual(before);
    state.inventory.amber = 0;
    expect(resolveEvent(state, "secure")).toContain("已封存");
    expect(state.inventory.fossil).toBe(1); expect(state.activeEvent).toBeNull(); expect(state.eventSeconds).toBe(0);
    expect(resolveEvent(state, "secure")).toBeNull(); expect(state.inventory.fossil).toBe(1);
  });

  it("accepts an existing sample stack even when every slot is occupied", () => {
    const state = createInitialState(0); state.layerIndex = 1; state.activeEvent = "化石富集"; state.eventSeconds = 12.5;
    fillBackpack(state, 9); state.inventory.fossil = 3; state.discoveries.push("fossil");
    expect(getStats(state).inventorySlotsUsed).toBe(10);
    expect(resolveEvent(state, "secure")).toContain("已封存");
    expect(state.inventory.fossil).toBe(4); expect(state.activeEvent).toBeNull(); expect(state.eventSeconds).toBe(0);
  });
});

describe("calibration at a completed expedition", () => {
  function completedState(): GameState {
    const state = createInitialState(0); state.layerIndex = LAYERS.length; state.sealedCaches = 2;
    state.runStats.cachesOpened = 5; state.boosts = { damage: 12, yield: 8, find: 6 };
    return state;
  }

  it.each([1, .7])("keeps the entire state when score %s yields no storable rewards", (score) => {
    const state = completedState(); fillBackpack(state); const before = structuredClone(state);
    expect(calibrateCache(state, score, () => 0)).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it("consumes one cache when only one of two perfect rewards can fit", () => {
    const state = completedState(); fillBackpack(state, 9); const rolls = [.9, 0, .7, 0], boosts = { ...state.boosts };
    const message = calibrateCache(state, 1, () => rolls.shift()!);
    expect(message).toContain("行星心脏"); expect(message).toContain("1 件宝物未收入");
    expect(state.inventory.earthHeart).toBe(1); expect(state.inventory.gravityEye).toBe(0);
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(6); expect(state.boosts).toEqual(boosts);
  });

  it.each([[1, 2], [.7, 1]])("stacks score %s rewards in a full backpack and consumes once", (score, count) => {
    const state = completedState(); fillBackpack(state, 9); state.inventory.coreSeed = 3; state.discoveries.push("coreSeed");
    const boosts = { ...state.boosts }; expect(getStats(state).inventorySlotsUsed).toBe(10);
    expect(calibrateCache(state, score, () => 0)).toContain("地核种子");
    expect(state.inventory.coreSeed).toBe(3 + count); expect(state.sealedCaches).toBe(1);
    expect(state.runStats.cachesOpened).toBe(6); expect(state.boosts).toEqual(boosts);
  });

  it("still consumes a full-backpack cache for the low-score dirt fallback", () => {
    const state = completedState(); fillBackpack(state); const boosts = { ...state.boosts };
    expect(calibrateCache(state, .2, () => 0)).toContain("回收");
    expect(state.dirt).toBeGreaterThan(0); expect(state.sealedCaches).toBe(1);
    expect(state.runStats.cachesOpened).toBe(6); expect(state.boosts).toEqual(boosts);
  });

  it.each([[1, 90, 90], [.7, 0, 60]])("keeps useful pre-core boosts at score %s when item rewards do not fit", (score, damage, find) => {
    const state = createInitialState(0); state.layerIndex = 6; state.sealedCaches = 2; fillBackpack(state);
    expect(calibrateCache(state, score, () => 0)).toContain("背包已满");
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(1);
    expect(state.boosts.damage).toBe(damage); expect(state.boosts.find).toBe(find);
  });
});
