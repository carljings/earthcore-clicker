import { describe, expect, it } from "vitest";
import { purchase } from "./actions";
import { LAYERS } from "./content";
import { blockHealth, getLayerDirt } from "./math";
import { getAutomaticMiningBaseIncome, getCacheWealthReward, getManualMiningBaseIncome, getMiningIncomeProjection } from "./mining-income";
import { advanceTime, dealDamage, manualDrill, openCache } from "./simulation";
import { createInitialState } from "./state";
import { createTerrain } from "./terrain";
import type { GameState, RunRules } from "./types";

function field(rules: RunRules = 2, layer = 4, awaiting = false): GameState {
  const state = createInitialState(0); state.runRules = rules; state.layerIndex = layer; state.terrain = createTerrain(rules); state.awaitingDescent = awaiting;
  state.blockIndex = awaiting ? LAYERS[layer].blocks - 1 : 0;
  state.blockHealth = Math.ceil(blockHealth(LAYERS[layer], state.blockIndex, rules) * (awaiting ? 1.25 : 1));
  return state;
}

function workIncome(state: GameState): { manualPerHit: number; automaticPerSecond: number } {
  const manual = structuredClone(state), automatic = structuredClone(state); manual.dirt = 0; automatic.dirt = 0;
  manualDrill(manual, () => 1);
  advanceTime(automatic, 1, () => 1, [{ tileIndex: 0, weight: 1, x: .5, y: .5 }]);
  expect(manual.runStats.blocksBroken).toBe(state.runStats.blocksBroken); expect(automatic.runStats.blocksBroken).toBe(state.runStats.blocksBroken);
  return { manualPerHit: manual.dirt, automaticPerSecond: automatic.dirt };
}

describe("mining income follows effective work", () => {
  it.each([1, 2] as const)("pays 75 percent during work and conserves normal block rewards under rules %s", (rules) => {
    for (const layer of [0, 2, 4, 6]) for (const awaiting of [false, true]) {
      const state = field(rules, layer, awaiting), health = state.blockHealth, reward = getLayerDirt(state);
      dealDamage(state, health / 4, false, () => 1); dealDamage(state, health / 4, false, () => 1);
      expect(state.dirt).toBeCloseTo(reward * .375, 8);
      dealDamage(state, health / 2, false, () => 1);
      expect(state.dirt).toBeCloseTo(reward, 8);
    }
  });

  it("does not repay saved progress and does not alter an existing balance before work", () => {
    const state = field(), health = state.blockHealth, reward = getLayerDirt(state); state.blockHealth = health * .4; state.dirt = 12345; state.inventory.amber = 7;
    const before = JSON.stringify(state); getMiningIncomeProjection(state); expect(JSON.stringify(state)).toBe(before);
    dealDamage(state, state.blockHealth, false, () => 1);
    expect(state.dirt - 12345).toBeCloseTo(reward * (.75 * .4 + .25), 8);
    expect(state.inventory.amber).toBe(7);
  });

  it("settles each actual block segment when a hit crosses multiple blocks", () => {
    const state = field(2, 2), layer = LAYERS[2];
    const damage = blockHealth(layer, 0, 2) + blockHealth(layer, 1, 2) + blockHealth(layer, 2, 2) / 2;
    dealDamage(state, damage, false, () => 1);
    expect(state.blockIndex).toBe(2);
    expect(state.dirt).toBeCloseTo(getLayerDirt(state) * 2.375, 8);
  });

  it.each(["force", "crew", "sporeTraining"] as const)("makes buying %s increase the corresponding income before a block breaks", (id) => {
    const state = field(); state.dirt = 1e9; state.tools.striker = 6; state.skills.crew = 2; state.skills.toolNetwork = 2;
    Object.assign(state.workers, { crawler: 2, sporeling: 3, golem: 1, badger: 1 });
    const before = workIncome(state); expect(purchase(state, id)).toBe(true); const after = workIncome(state);
    if (id === "force") expect(after.manualPerHit).toBeGreaterThan(before.manualPerHit);
    else expect(after.automaticPerSecond).toBeGreaterThan(before.automaticPerSecond);
  });

  it("makes stronger workers and physical tools earn more in the same ground", () => {
    const workerIncome = (["sporeling", "crawler", "badger", "golem"] as const).map((id) => { const state = field(); state.workers[id] = 1; return workIncome(state).automaticPerSecond; });
    expect(workerIncome).toEqual([...workerIncome].sort((a, b) => a - b)); expect(new Set(workerIncome).size).toBe(4);
    const spoon = field(), drill = field(); manualDrill(spoon, () => 1, 1); manualDrill(drill, () => 1, 3.2);
    expect(drill.dirt).toBeGreaterThan(spoon.dirt);
  });

  it.each([1, 2] as const)("matches the non-critical spoon and full-work projection under rules %s without mutating state", (rules) => {
    const state = field(rules); state.tools.striker = 2; state.workers.crawler = 1; state.activeEvent = "磁暴前兆"; state.eventSeconds = 20;
    const before = JSON.stringify(state), projection = getMiningIncomeProjection(state), actual = workIncome(state);
    expect(JSON.stringify(state)).toBe(before);
    expect(actual.manualPerHit).toBeCloseTo(projection.manualPerHit, 8); expect(actual.automaticPerSecond).toBeCloseTo(projection.automaticPerSecond, 8);
  });

  it("increases the base work component by ten percent of its surface value per layer", () => {
    const state = field(2, 0); state.workers.crawler = 1;
    expect(getManualMiningBaseIncome(state)).toBe(1); expect(getAutomaticMiningBaseIncome(state)).toBe(3);
    state.layerIndex = 1;
    expect(getManualMiningBaseIncome(state)).toBeCloseTo(1.1); expect(getAutomaticMiningBaseIncome(state)).toBeCloseTo(3.3);
  });

  it.each([[0, 0, 144], [1, 0, 1739], [4, 2, 136080], [6, 4, 2216160]])("quotes the exact existing wealth-cache payment at layer %s with cacheYield %s", (layer, level, reward) => {
    const state = field(2, layer); state.skills.cacheYield = level; state.sealedCaches = 1;
    const before = JSON.stringify(state); expect(getCacheWealthReward(state)).toBe(reward); expect(JSON.stringify(state)).toBe(before);
    openCache(state, "wealth", () => 1);
    expect(state.dirt).toBe(reward); expect(state.sealedCaches).toBe(0); expect(state.boosts.yield).toBe(45);
  });

  it("keeps automatic earnings independent of frame subdivision and grants nothing on empty ground", () => {
    const one = field(), sixty = field(); one.workers.crawler = 1; sixty.workers.crawler = 1; const targets = [{ tileIndex: 0, weight: 1, x: .5, y: .5 }];
    advanceTime(one, 1, () => 1, targets); for (let frame = 0; frame < 60; frame += 1) advanceTime(sixty, 1 / 60, () => 1, targets);
    expect(sixty.dirt).toBeCloseTo(one.dirt, 8);
    for (const tile of one.terrain) { tile.stage = 4; tile.health = 0; } const dirt = one.dirt;
    manualDrill(one, () => 1); advanceTime(one, 1, () => 1, targets);
    expect(one.dirt).toBe(dirt); expect(getMiningIncomeProjection(one)).toEqual({ manualPerHit: 0, automaticPerSecond: 0 });
  });
});
