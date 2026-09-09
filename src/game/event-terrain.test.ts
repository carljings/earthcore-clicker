import { describe, expect, it } from "vitest";
import { LAYERS } from "./content";
import { blockHealth, getStats } from "./math";
import { advanceTime, decodeEvent, descend, manualDrill, resolveEvent } from "./simulation";
import { createInitialState, normalizeState } from "./state";
import { campaignTerrainHealth, createTerrain, emptyTerrain, normalizeTerrain, terrainRemainingHealth, terrainTileRemainingHealth, TERRAIN_TILE_COUNT } from "./terrain";
import type { GameState, RunRules } from "./types";

function strikeNextTile(state: GameState): boolean {
  const tileIndex = state.terrain.findIndex((tile) => tile.stage < 4);
  if (tileIndex < 0) return false;
  const seconds = terrainTileRemainingHealth(state.terrain[tileIndex], state.runRules) / getStats(state).autoDamage + 1;
  advanceTime(state, seconds, () => 1, [{ tileIndex, weight: 1, x: .5, y: .5 }]);
  return true;
}

describe.each([1, 2] as RunRules[])("event terrain budget under rules %i", (runRules) => {
  it.each([["push", false], ["push", true], ["decode", false], ["decode", true]] as const)("can finish after failing every %s event (reload: %s)", (failure, reload) => {
    let state = createInitialState(0); state.runRules = runRules; state.terrain = createTerrain(runRules);
    state.blockHealth = blockHealth(LAYERS[0], 0, runRules); state.workers.crawler = 1; state.skills.coreMastery = 1;
    for (let strikes = 0; strikes < TERRAIN_TILE_COUNT + LAYERS.length * 2 && state.layerIndex < LAYERS.length; strikes += 1) {
      if (state.awaitingDescent) {
        expect(descend(state)).toBe(true);
        const health = state.blockHealth, terrainHealth = terrainRemainingHealth(state.terrain, runRules);
        if (failure === "push") resolveEvent(state, "push", () => 1); else decodeEvent(state, false);
        expect(state.blockHealth).toBe(Math.ceil(health * (failure === "push" ? 1.2 : 1.1)));
        expect(terrainRemainingHealth(state.terrain, runRules) - terrainHealth).toBeCloseTo(state.blockHealth - health, 4);
        if (reload) {
          const terrainBefore = structuredClone(state.terrain); state = normalizeState(state, 0);
          expect(state.terrain).toEqual(terrainBefore);
        }
        expect(state.blockHealth).toBe(Math.ceil(health * (failure === "push" ? 1.2 : 1.1)));
      }
      if (!strikeNextTile(state)) break;
    }
    expect(state.layerIndex).toBe(LAYERS.length);
    expect(state.blockHealth).toBe(0);
  });

  it("repairs an already exhausted saved field without discarding its remaining chapter", () => {
    const saved = createInitialState(0); saved.runRules = runRules; saved.layerIndex = LAYERS.length - 1;
    saved.blockIndex = LAYERS[saved.layerIndex].blocks - 1;
    saved.blockHealth = blockHealth(LAYERS[saved.layerIndex], saved.blockIndex, runRules) / 2;
    saved.workers.crawler = 1; saved.skills.coreMastery = 1; emptyTerrain(saved);
    const loaded = normalizeState(saved, 0);
    expect(loaded.blockHealth).toBe(saved.blockHealth);
    expect(terrainRemainingHealth(loaded.terrain, runRules)).toBeGreaterThanOrEqual(loaded.blockHealth);
    for (let strikes = 0; strikes < TERRAIN_TILE_COUNT && loaded.layerIndex < LAYERS.length; strikes += 1) expect(strikeNextTile(loaded)).toBe(true);
    expect(loaded.layerIndex).toBe(LAYERS.length);
  });

  it("keeps manual drilling available when an older run exhausts its last tile", () => {
    const state = createInitialState(0); state.runRules = runRules; state.layerIndex = LAYERS.length - 1;
    state.blockIndex = LAYERS[state.layerIndex].blocks - 1; state.blockHealth = 100; state.tools.striker = 100; state.skills.coreMastery = 1;
    emptyTerrain(state); state.terrain[9] = { stage: 3, health: 10 };
    expect(manualDrill(state, () => 1, 1, 9)).toBe(10);
    expect(state.blockHealth).toBe(90);
    expect(state.terrain[9]).toEqual({ stage: 3, health: 90 });
    expect(manualDrill(state, () => 1, 1, 9)).toBe(90);
    expect(state.layerIndex).toBe(LAYERS.length);
  });

  it("still bounds corrupt terrain durability after allowing event reinforcement", () => {
    const terrain = createTerrain(runRules); terrain[0].health = 1e100;
    const loaded = normalizeTerrain(terrain, runRules)!;
    expect(loaded[0].health).toBeGreaterThan(0);
    expect(loaded[0].health).toBeLessThan(campaignTerrainHealth(runRules));
  });
});
