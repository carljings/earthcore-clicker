import { describe, expect, it } from "vitest";
import { canPurchase, purchase } from "./actions";
import { LAYERS, SKILLS } from "./content";
import { blockHealth, getDepthKm, getLayerDirt, getStats, getWorkerBasePower } from "./math";
import { advanceTime, descend, estimateOffline, prestige } from "./simulation";
import { createInitialState, normalizeState } from "./state";
import { campaignTerrainHealth, createTerrain, damageTerrainTile, getTerrainStageHealth, terrainRemainingHealth } from "./terrain";
import type { SkillId } from "./types";

describe("versioned expedition rules", () => {
  it("preserves a V6 run's exact owned state, partial cell, chapter health and production", () => {
    const previous = createInitialState(1_000); previous.runRules = 1; previous.version = 6;
    previous.terrain = createTerrain(1); previous.terrain[17] = { stage: 2, health: 1234.5 }; previous.terrain[4] = { stage: 4, health: 0 };
    previous.layerIndex = 3; previous.blockIndex = 7; previous.blockHealth = blockHealth(LAYERS[3], 7, 1) * .37;
    previous.workers.crawler = 4; previous.tools.striker = 8; previous.skills.force = 4; previous.dirt = 12345.75;
    previous.inventory.amber = 11; previous.discoveries = ["amber"]; previous.equipped = ["amber"];
    const { runRules: _oldFlag, ...saved } = previous;
    const loaded = normalizeState(saved, 2_000);
    expect(loaded.runRules).toBe(1); expect(loaded.version).toBe(7);
    expect(loaded.terrain).toEqual(previous.terrain); expect(loaded.blockHealth).toBe(previous.blockHealth);
    expect(loaded.dirt).toBe(previous.dirt); expect(loaded.inventory).toEqual(previous.inventory);
    expect(loaded.tools).toEqual(previous.tools); expect(loaded.workers).toEqual(previous.workers); expect(loaded.skills).toEqual(previous.skills);
    expect(getStats(loaded)).toEqual(getStats(previous)); expect(getDepthKm(loaded)).toBe(getDepthKm(previous));
    expect(normalizeState(loaded).runRules).toBe(1);
    loaded.awaitingDescent = true; expect(descend(loaded)).toBe(true);
    expect(loaded.blockHealth).toBe(blockHealth(LAYERS[4], 0, 1));
    damageTerrainTile(loaded, 0, 12); expect(loaded.terrain[0]).toEqual({ stage: 1, health: 160 });
  });

  it("starts new and renewed expeditions in deep rules, retaining permanent discoveries", () => {
    expect(normalizeState({}).runRules).toBe(2);
    const completed = createInitialState(); completed.runRules = 1; completed.layerIndex = LAYERS.length;
    completed.discoveries = ["amber"]; completed.research.drive = 2;
    const next = prestige(completed, 1_000)!.state;
    expect(next.runRules).toBe(2); expect(next.terrain.every(tile => tile.stage === 0 && tile.health === 480)).toBe(true);
    expect(next.discoveries).toEqual(["amber"]); expect(next.research.drive).toBe(2); expect(next.coresReached).toBe(1);
    expect(normalizeState(next).terrain).toEqual(next.terrain);
  });

  it.each([1, 2] as const)("keeps all 140 cells sufficient for every chapter under rules %s", runRules => {
    const state = createInitialState(); state.runRules = runRules; state.terrain = createTerrain(runRules);
    const total = LAYERS.reduce((sum, layer) => sum + Array.from({ length: layer.blocks }, (_, i) => blockHealth(layer, i, runRules)).reduce((sum, health) => sum + health, 0), 0);
    expect(campaignTerrainHealth(runRules)).toBeGreaterThanOrEqual(total);
    expect(campaignTerrainHealth(runRules) - total).toBeLessThan(300);
    const perCell = terrainRemainingHealth([state.terrain[0]], runRules);
    for (let i = 0; i < 140; i++) damageTerrainTile(state, i, perCell);
    expect(state.terrain.every(tile => tile.stage === 4 && tile.health === 0)).toBe(true);
    expect(getTerrainStageHealth(runRules)).toHaveLength(5);
  });

  it("keeps training, mastery, combo and overdrive meaningful for team strikes", () => {
    const state = createInitialState(); state.workers.crawler = 4;
    const base = getStats(state); expect(base.teamStrikeDamage).toBeGreaterThan(0);
    state.skills.force = 1; expect(getStats(state).clickDamage / base.clickDamage).toBeCloseTo(1.15);
    expect(getStats(state).teamStrikeDamage / base.teamStrikeDamage).toBeCloseTo(1.15);
    const trained = getStats(state); state.skills.manualMastery = 1;
    expect(getStats(state).clickDamage).toBeCloseTo(trained.clickDamage * 2);
    state.combo = 25; const combo = getStats(state); expect(combo.teamStrikeDamage).toBeGreaterThan(trained.teamStrikeDamage * 2);
    state.skills.overdrive = 1; expect(getStats(state).teamStrikeDamage).toBeGreaterThan(combo.teamStrikeDamage);
    state.runRules = 1; expect(getStats(state).teamStrikeDamage).toBe(0);
  });

  it("reports worker power and chapter yield for the current run, with no silent legacy change", () => {
    const state = createInitialState(); state.layerIndex = 2;
    expect(getWorkerBasePower(state, "crawler")).toBe(180); expect(getWorkerBasePower(state, "golem")).toBe(600);
    expect(getWorkerBasePower(state, "hauler")).toBe(0); expect(getLayerDirt(state)).toBe(285);
    state.runRules = 1; expect(getWorkerBasePower(state, "crawler")).toBe(3.6); expect(getLayerDirt(state)).toBe(95);
  });

  it("pays working income only for the actual applied strike share, including clipped cells", () => {
    const state = createInitialState(); state.layerIndex = 2; state.blockIndex = 10; state.blockHealth = blockHealth(LAYERS[2], state.blockIndex); state.workers.crawler = 1;
    const chapterHealth = state.blockHealth, basePerSecond = 3 * (1 + state.layerIndex * .1), progressPerDamage = .75 * getLayerDirt(state) / chapterHealth;
    advanceTime(state, 1, () => 1, []); expect(state.dirt).toBe(0);
    advanceTime(state, 1, () => 1, [{ tileIndex: 9, weight: .5, x: .5, y: .5 }]);
    expect(state.dirt).toBeCloseTo(basePerSecond * .5 + progressPerDamage * 90);
    expect(state.blockHealth).toBe(chapterHealth - 90); expect(state.terrain[9].health).toBe(390);
    state.terrain[9] = { stage: 4, health: 0 }; const before = state.dirt;
    advanceTime(state, 1, () => 1, [{ tileIndex: 9, weight: 1, x: .5, y: .5 }]); expect(state.dirt).toBe(before);
    state.terrain[9] = { stage: 3, health: 1 };
    advanceTime(state, 1, () => 1, [{ tileIndex: 9, weight: 1, x: .5, y: .5 }]);
    expect(state.dirt - before).toBeCloseTo(basePerSecond / 180 + progressPerDamage);
    expect(state.blockHealth).toBe(chapterHealth - 91); expect(state.terrain[9]).toEqual({ stage: 4, health: 0 });
    state.runRules = 1; state.terrain = createTerrain(1); state.blockHealth = blockHealth(LAYERS[2], state.blockIndex, 1);
    const legacyDirt = state.dirt, legacyHealth = state.blockHealth, legacyBase = 1 * (1 + state.layerIndex * .1), legacyProgress = .75 * getLayerDirt(state) * 3.6 / legacyHealth;
    advanceTime(state, 1, () => 1, [{ tileIndex: 2, weight: 1, x: .5, y: .5 }]);
    expect(state.dirt - legacyDirt).toBeCloseTo(legacyBase + legacyProgress); expect(legacyHealth - state.blockHealth).toBeCloseTo(3.6);
    expect(state.terrain[2].health).toBeCloseTo(8.4); expect(state.runStats.blocksBroken).toBe(0);
  });

  it("pays classic helpers on an effective strike without waiting for a broken block", () => {
    const state = createInitialState(); state.runRules = 1; state.terrain = createTerrain(1); state.layerIndex = 2; state.blockIndex = 10;
    state.blockHealth = blockHealth(LAYERS[2], state.blockIndex, 1); state.workers.crawler = 1;
    const blocks = state.runStats.blocksBroken, chapterHealth = state.blockHealth;
    const baseIncome = 1 * (1 + state.layerIndex * .1), progressIncome = .75 * getLayerDirt(state) * 3.6 / chapterHealth;
    const expectedIncome = baseIncome + progressIncome;
    advanceTime(state, 1, () => 1, []); expect(state.dirt).toBe(0);
    advanceTime(state, 1, () => 1, [{ tileIndex: 3, weight: 1, x: .5, y: .5 }]);
    expect(state.dirt).toBeCloseTo(expectedIncome); expect(chapterHealth - state.blockHealth).toBeCloseTo(3.6);
    expect(state.terrain[3].health).toBeCloseTo(8.4); expect(state.runStats.blocksBroken).toBe(blocks);
    state.terrain[3] = { stage: 4, health: 0 };
    advanceTime(state, 1, () => 1, [{ tileIndex: 3, weight: 1, x: .5, y: .5 }]); expect(state.dirt).toBeCloseTo(expectedIncome);
    state.layerIndex = 7; advanceTime(state, 10, () => 1); expect(state.dirt).toBeCloseTo(expectedIncome);
  });

  it("keeps short offline work income consistent with online work without granting income after completion", () => {
    const online = createInitialState(0); online.layerIndex = 2; online.blockHealth = blockHealth(LAYERS[2], 10); online.workers.crawler = 1;
    const offline = structuredClone(online);
    advanceTime(online, 1, () => 1, [{ tileIndex: 1, weight: 1, x: .5, y: .5 }]);
    expect(estimateOffline(offline, 1).dirt).toBeCloseTo(online.dirt);
    offline.layerIndex = LAYERS.length; const balance = offline.dirt;
    advanceTime(offline, 10, () => 1); expect(offline.dirt).toBe(balance);
  });

  it("keeps the final skill exactly ten billion and gated behind a completed expedition", () => {
    const state = createInitialState(); state.dirt = 10_000_000_000;
    for (const skill of SKILLS) state.skills[skill.id as SkillId] = skill.id === "coreMastery" ? 0 : skill.maxLevel ?? 0;
    expect(canPurchase(state, "coreMastery")).toBe(false);
    state.coresReached = 1; state.dirt -= 1; expect(canPurchase(state, "coreMastery")).toBe(false);
    state.dirt += 1; const before = getStats(state).clickDamage;
    expect(purchase(state, "coreMastery")).toBe(true); expect(state.dirt).toBe(0); expect(state.skills.coreMastery).toBe(1);
    expect(getStats(state).clickDamage).toBeCloseTo(before * 5);
  });
});
