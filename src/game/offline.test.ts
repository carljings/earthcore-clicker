import { describe, expect, it } from "vitest";
import { LAYERS, RELIC_FRAGMENTS, SKILLS, TOOLS, TREASURES, WORKERS } from "./content";
import { blockHealth, getStats } from "./math";
import { getAutomaticMiningBaseIncome, getBlockDirtReward } from "./mining-income";
import { loadGame, saveGame } from "./save";
import { estimateOffline } from "./simulation";
import { createInitialState } from "./state";
import { createTerrain } from "./terrain";
import type { GameState, RunRules } from "./types";

function farm(runRules: RunRules): GameState {
  const state = createInitialState(0); state.runRules = runRules; state.terrain = createTerrain(runRules);
  state.blockIndex = LAYERS[0].blocks - 1; state.awaitingDescent = true;
  state.blockHealth = Math.ceil(blockHealth(LAYERS[0], state.blockIndex, runRules) * 1.25); state.workers.crawler = 1;
  return state;
}

function maxedFarm(): GameState {
  const state = farm(2);
  for (const item of TOOLS) state.tools[item.id as keyof GameState["tools"]] = item.maxLevel!;
  for (const item of WORKERS) state.workers[item.id as keyof GameState["workers"]] = item.maxLevel!;
  for (const item of SKILLS) state.skills[item.id as keyof GameState["skills"]] = item.maxLevel!;
  state.research = { drive: 100, automation: 100, geology: 100 };
  state.discoveries = TREASURES.map((item) => item.id); state.relicFragments = RELIC_FRAGMENTS.map((relic) => relic.id);
  return state;
}

function expectedFarmIncome(state: GameState, seconds: number): { dirt: number; blocks: number } {
  const damage = getStats(state).autoDamage * seconds, health = state.blockHealth, blocks = Math.floor(damage / health), reward = getBlockDirtReward(state);
  return { blocks, dirt: getAutomaticMiningBaseIncome(state) * seconds + reward * blocks + reward * .75 * (damage % health) / health };
}

function storage(): Storage {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, clear: () => values.clear(), getItem: (key) => values.get(key) ?? null, key: (index) => [...values.keys()][index] ?? null, removeItem: (key) => void values.delete(key), setItem: (key, value) => void values.set(key, value) };
}

function boundedRandom() {
  let calls = 0, seed = 123456789;
  return { get calls() { return calls; }, next: () => {
    if (++calls > 100_000) throw new Error("Offline settlement exceeded its random-call budget");
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  } };
}

describe("complete offline settlement", () => {
  it.each([
    [1, 7200, 9697.734939759037, 312, 59],
    [1, 28800, 38792.93975903615, 1249, 70],
    [2, 7200, 146514.7469879518, 15614, 45],
    [2, 28800, 586060.9879518072, 62457, 14]
  ] as const)("settles all %i-rule farming for %i seconds", (runRules, seconds, dirt, blocks, health) => {
    const state = farm(runRules), terrain = structuredClone(state.terrain);
    const result = estimateOffline(state, seconds, () => 1);
    expect(result.seconds).toBe(seconds); expect(result.treasures).toBe(0);
    expect(result.dirt).toBeCloseTo(dirt, 4); expect(state.dirt).toBeCloseTo(dirt, 4);
    expect(state.runStats.blocksBroken).toBe(blocks); expect(state.blockHealth).toBeCloseTo(health, 4);
    expect(state.layerIndex).toBe(0); expect(state.awaitingDescent).toBe(true); expect(state.terrain).toEqual(terrain);
  });

  it.each([[1, 10.50301204819277, 0, 54.2], [2, 237.90060240963857, 17, 54]] as const)("settles effects before their distinct expiry times under rules %i", (runRules, dirt, blocks, health) => {
    const state = farm(runRules); state.boosts = { damage: 2, yield: 3, find: 4 }; state.activeEvent = "地下空洞"; state.eventSeconds = 1;
    const result = estimateOffline(state, 5, () => 1);
    expect(result.dirt).toBeCloseTo(dirt, 6); expect(state.blockHealth).toBeCloseTo(health, 6); expect(state.runStats.blocksBroken).toBe(blocks);
    expect(state.boosts).toEqual({ damage: 0, yield: 0, find: 0 }); expect(state.activeEvent).toBeNull(); expect(state.eventSeconds).toBe(0);
  });

  it.each([1, 2] as const)("stops work income and rewards when purchased mastery completes the core under rules %i", (runRules) => {
    const state = farm(runRules); state.layerIndex = LAYERS.length - 1; state.blockIndex = LAYERS[state.layerIndex].blocks - 1;
    state.awaitingDescent = false; state.blockHealth = 100; state.skills.coreMastery = 1;
    const dirt = getAutomaticMiningBaseIncome(state) * 100 / getStats(state).autoDamage + getBlockDirtReward(state) * (.25 + .75 * 100 / blockHealth(LAYERS[state.layerIndex], state.blockIndex, runRules));
    const result = estimateOffline(state, 28800, () => 1);
    expect(result.seconds).toBe(28800); expect(result.dirt).toBeCloseTo(dirt, 6);
    expect(state.layerIndex).toBe(LAYERS.length); expect(state.blockHealth).toBe(0); expect(state.runStats.blocksBroken).toBe(1);
    expect(getStats(state).inventoryCount).toBe(2); expect(state.sealedCaches).toBe(2);
    const finished = structuredClone(state);
    expect(estimateOffline(state, 7200, () => 1)).toEqual({ seconds: 7200, dirt: 0, treasures: 0 }); expect(state).toEqual(finished);
  });

  it("expires events and boosts without granting income when no worker can mine", () => {
    const state = farm(2); state.workers.crawler = 0; state.boosts = { damage: 2, yield: 3, find: 4 };
    state.activeEvent = "地下空洞"; state.eventSeconds = 1;
    expect(estimateOffline(state, 5, () => 1)).toEqual({ seconds: 5, dirt: 0, treasures: 0 });
    expect(state.blockHealth).toBe(83); expect(state.runStats.blocksBroken).toBe(0);
    expect(state.boosts).toEqual({ damage: 0, yield: 0, find: 0 }); expect(state.activeEvent).toBeNull(); expect(state.eventSeconds).toBe(0);
  });

  it("preserves reinforced waiting-block health across fractional timer boundaries", () => {
    const state = farm(1); state.blockHealth = 100; state.activeEvent = "磁暴前兆"; state.eventSeconds = .001;
    estimateOffline(state, 1, () => 1);
    expect(state.blockHealth).toBeCloseTo(96.4, 8);
    expect(state.runStats.blocksBroken).toBe(0);
  });

  it.each([.5, 1.9])("retains all %s seconds of a short background interval", (seconds) => {
    const state = farm(2), expected = expectedFarmIncome(state, seconds);
    const result = estimateOffline(state, seconds, () => 1);
    expect(result.seconds).toBe(seconds); expect(result.dirt).toBeCloseTo(expected.dirt, 8);
    expect(state.runStats.blocksBroken).toBe(expected.blocks);
  });

  it("settles a maxed eight-hour run with bounded work and preserves large rewards through saving", () => {
    const state = maxedFarm(), expected = expectedFarmIncome(state, 28800), random = boundedRandom();
    const started = performance.now(), result = estimateOffline(state, 28800, random.next);
    expect(performance.now() - started).toBeLessThan(4000); expect(random.calls).toBeLessThanOrEqual(100_000);
    expect(result.seconds).toBe(28800); expect(result.dirt / expected.dirt).toBeCloseTo(1, 10);
    expect(state.runStats.blocksBroken).toBe(expected.blocks); expect(state.blockHealth).toBeGreaterThan(0); expect(state.blockHealth).toBeLessThanOrEqual(83);
    expect(state.sealedCaches).toBeGreaterThan(1_000_000); expect(Math.max(...Object.values(state.inventory))).toBeGreaterThan(1_000_000);
    const saved = storage(); expect(saveGame(state, saved, 1000)).toBe(true);
    const loaded = loadGame(saved, 1000).state;
    expect(loaded.inventory).toEqual(state.inventory); expect(loaded.sealedCaches).toBe(state.sealedCaches);
    expect(loaded.runStats.blocksBroken).toBe(state.runStats.blocksBroken); expect(loaded.dirt).toBe(state.dirt);
  });

  it("finishes grandfathered high production while saturating counters at safe integers", () => {
    const state = maxedFarm();
    for (const key of Object.keys(state.tools) as (keyof GameState["tools"])[]) state.tools[key] = 10_000;
    for (const key of Object.keys(state.workers) as (keyof GameState["workers"])[]) state.workers[key] = 10_000;
    for (const key of Object.keys(state.skills) as (keyof GameState["skills"])[]) state.skills[key] = 10_000;
    const expected = expectedFarmIncome(state, 28800), random = boundedRandom();
    const started = performance.now(), result = estimateOffline(state, 28800, random.next);
    expect(performance.now() - started).toBeLessThan(4000); expect(result.seconds).toBe(28800);
    expect(Number.isFinite(result.dirt)).toBe(true); expect(result.dirt / expected.dirt).toBeCloseTo(1, 10);
    expect(state.runStats.blocksBroken).toBe(Number.MAX_SAFE_INTEGER); expect(state.sealedCaches).toBe(Number.MAX_SAFE_INTEGER);
    expect(Object.values(state.inventory).some((count) => count === Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(Object.values(state.inventory).every(Number.isSafeInteger)).toBe(true); expect(Number.isFinite(state.blockHealth)).toBe(true);
    expect(state.blockHealth).toBeGreaterThan(0); expect(state.blockHealth).toBeLessThanOrEqual(83);
  });

  it("retains a tiny partial block when a large damage total is an exact multiple of full blocks", () => {
    const state = maxedFarm(); state.blockHealth = .01;
    for (const item of TREASURES.filter((entry) => entry.minLayer === 0)) state.inventory[item.id] = 1;
    const damage = getStats(state).autoDamage * 4328; expect(damage % 83).toBe(0);
    estimateOffline(state, 4328, () => 1);
    expect(state.runStats.blocksBroken).toBe(damage / 83);
    expect(state.blockHealth).toBeCloseTo(.01, 8);
  });
});
