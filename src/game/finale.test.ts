import { describe, expect, it } from "vitest";
import { canPurchase, purchase, unlockBadges } from "./actions";
import { LAYERS } from "./content";
import { completeExpedition, hasWon, isFinaleExtraction } from "./finale";
import { blockHealth, getStats } from "./math";
import { advanceTime, dealDamage, descend, estimateOffline, manualDrill, prestige } from "./simulation";
import { createInitialState, normalizeState } from "./state";
import { emptyTerrain } from "./terrain";
import type { RunRules } from "./types";

function lastBlock(runRules: RunRules = 2) {
  const state = createInitialState(0); state.runRules = runRules; state.layerIndex = LAYERS.length - 1;
  state.blockIndex = LAYERS[state.layerIndex].blocks - 1; state.blockHealth = 1;
  state.runStats.layersCleared = LAYERS.length - 1; state.workers.crawler = 1;
  return state;
}

describe("ten-billion-dirt expedition finale", () => {
  it.each([1, 2] as const)("keeps first-run extraction active at the core under rules %s", (runRules) => {
    const state = lastBlock(runRules); dealDamage(state, 1, false, () => 1);
    expect(state.layerIndex).toBe(LAYERS.length - 1); expect(state.awaitingDescent).toBe(true);
    expect(isFinaleExtraction(state)).toBe(true); expect(hasWon(state)).toBe(false); expect(completeExpedition(state)).toBe(false);
    expect(getStats(state).atCore).toBe(false); expect(prestige(state)).toBeNull(); expect(descend(state)).toBe(false);
    expect(state.runStats.layersCleared).toBe(LAYERS.length); expect(state.sealedCaches).toBe(2);
    const inventory = structuredClone(state.inventory), relics = [...state.relicFragments];
    dealDamage(state, state.blockHealth * 3, false, () => 1);
    expect(state.runStats.layersCleared).toBe(LAYERS.length); expect(state.sealedCaches).toBe(2);
    expect(state.inventory).toEqual(inventory); expect(state.relicFragments).toEqual(relics);
    emptyTerrain(state); const manualBalance = state.dirt;
    expect(manualDrill(state, () => 1, 1, 0)).toBeGreaterThan(0); expect(state.dirt).toBeGreaterThan(manualBalance);
    const autoBalance = state.dirt; advanceTime(state, 1, () => 1, [{ tileIndex: 0, weight: 1, x: .5, y: .5 }]);
    expect(state.dirt).toBeGreaterThan(autoBalance); expect(estimateOffline(state, 60, () => 1).dirt).toBeGreaterThan(0);
    expect(state.layerIndex).toBe(LAYERS.length - 1); expect(state.skills.coreMastery).toBe(0);
  });

  it("requires its prerequisite and ten billion spendable dirt, then completes immediately", () => {
    const state = lastBlock(); dealDamage(state, 1, false, () => 1); state.dirt = 10_000_000_000;
    expect(canPurchase(state, "coreMastery")).toBe(false); state.skills.earthSong = 1; state.dirt -= 1;
    const insufficient = structuredClone(state); expect(purchase(state, "coreMastery")).toBe(false); expect(state).toEqual(insufficient);
    state.dirt += 1; const caches = state.sealedCaches, inventory = structuredClone(state.inventory);
    expect(purchase(state, "coreMastery")).toBe(true); expect(state.dirt).toBe(0); expect(state.skills.coreMastery).toBe(1);
    expect(getStats(state).atCore).toBe(true); expect(state.awaitingDescent).toBe(false); expect(state.blockHealth).toBe(0);
    expect(state.terrain.every((tile) => tile.stage === 4)).toBe(true); expect(state.sealedCaches).toBe(caches); expect(state.inventory).toEqual(inventory);
    const completed = structuredClone(state); expect(hasWon(state)).toBe(true); expect(isFinaleExtraction(state)).toBe(false);
    expect(completeExpedition(state)).toBe(false); expect(purchase(state, "coreMastery")).toBe(false);
    expect(manualDrill(state, () => 1)).toBe(0); expect(estimateOffline(state, 60, () => 1).dirt).toBe(0); expect(state).toEqual(completed);
    expect(prestige(state)?.state.coresReached).toBe(1);
  });

  it("lets an early mastery purchase boost production but requires clearing the last layer", () => {
    const state = createInitialState(0); state.dirt = 10_000_000_000; state.skills.earthSong = 1; state.workers.crawler = 1;
    const before = getStats(state); expect(purchase(state, "coreMastery")).toBe(true);
    expect(getStats(state).atCore).toBe(false); expect(prestige(state)).toBeNull(); expect(getStats(state).autoDamage).toBeCloseTo(before.autoDamage * 5);
    state.layerIndex = LAYERS.length - 1; state.blockIndex = LAYERS[state.layerIndex].blocks - 1; state.blockHealth = 1;
    dealDamage(state, 1, false, () => 1); expect(getStats(state).atCore).toBe(true); expect(state.sealedCaches).toBe(2);
  });

  it.each([1, 2] as const)("reopens an old completed save without losing assets under rules %s", (runRules) => {
    const saved = lastBlock(runRules); saved.version = 7; saved.layerIndex = LAYERS.length; saved.blockIndex = 0; saved.blockHealth = 0;
    saved.dirt = 49_123_456.75; saved.tools.striker = 12; saved.workers.crawler = 7; saved.skills.earthSong = 1;
    saved.inventory.amber = 23; saved.discoveries = ["amber"]; saved.equipped = ["amber"];
    saved.research.drive = 4; saved.coreData = 9; saved.coresReached = 2; saved.badges = ["coreWitness"];
    saved.relicFragments = ["innerCoreRelic"]; saved.sealedCaches = 11; saved.runStats.layersCleared = LAYERS.length; emptyTerrain(saved);
    const loaded = normalizeState(saved, 0);
    expect(loaded.version).toBe(8); expect(loaded.layerIndex).toBe(LAYERS.length - 1); expect(loaded.awaitingDescent).toBe(true);
    expect(loaded.blockIndex).toBe(LAYERS.at(-1)!.blocks - 1);
    expect(loaded.blockHealth).toBe(Math.ceil(blockHealth(LAYERS.at(-1)!, loaded.blockIndex, runRules) * 1.25));
    for (const key of ["dirt", "tools", "workers", "skills", "inventory", "discoveries", "equipped", "research", "coreData", "coresReached", "badges", "relicFragments", "sealedCaches", "runStats", "terrain"] as const) expect(loaded[key]).toEqual(saved[key]);
    loaded.blockHealth -= 12.5; const resumed = normalizeState(loaded, 0); expect(resumed).toEqual(loaded);
    const balance = resumed.dirt; expect(manualDrill(resumed, () => 1, 1, 0)).toBeGreaterThan(0); expect(resumed.dirt).toBeGreaterThan(balance);
    expect(unlockBadges(resumed).some((badge) => badge.id === "coreWitness")).toBe(false);
  });

  it("keeps legitimate completed saves finished and rejects prestige before mastery", () => {
    const saved = lastBlock(); saved.layerIndex = LAYERS.length; saved.blockIndex = 0; saved.blockHealth = 0; emptyTerrain(saved);
    expect(prestige(saved)).toBeNull(); saved.skills.coreMastery = 1;
    expect(normalizeState(saved, 0)).toEqual(saved); expect(prestige(saved)).not.toBeNull();
  });

  it("awards the core witness badge on contact without awarding victory", () => {
    const state = lastBlock(); dealDamage(state, 1, false, () => 1);
    expect(unlockBadges(state).some((badge) => badge.id === "coreWitness")).toBe(true);
    expect(unlockBadges(state).some((badge) => badge.id === "coreWitness")).toBe(false);
    expect(getStats(state).atCore).toBe(false); expect(prestige(state)).toBeNull();
  });
});
