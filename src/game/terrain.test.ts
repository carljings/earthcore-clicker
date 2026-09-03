import { describe, expect, it } from "vitest";
import { LAYERS } from "./content";
import { blockHealth } from "./math";
import { createInitialState, normalizeState } from "./state";
import { TERRAIN_STAGE_HEALTH, TERRAIN_TILE_COUNT, campaignTerrainHealth, createTerrain, damageTerrainAutomatically, damageTerrainTile, terrainRemainingHealth } from "./terrain";

describe("per-tile terrain progression", () => {
  it("starts every new run as 140 untouched grass tiles", () => {
    const terrain = createTerrain();
    expect(terrain).toHaveLength(TERRAIN_TILE_COUNT);
    expect(terrain.every((tile) => tile.stage === 0 && tile.health === TERRAIN_STAGE_HEALTH[0])).toBe(true);
    expect(createInitialState().terrain).toEqual(terrain);
  });

  it("advances only the selected tile from grass to dirt", () => {
    const state = createInitialState(), before = state.terrain[1];
    const result = damageTerrainTile(state, 0, TERRAIN_STAGE_HEALTH[0]);
    expect(result.consumed).toBe(TERRAIN_STAGE_HEALTH[0]);
    expect(state.terrain[0]).toEqual({ stage: 1, health: TERRAIN_STAGE_HEALTH[1] });
    expect(state.terrain[1]).toEqual(before);
  });

  it("carries one large hit through dirt, brick, mantle and into an empty hole", () => {
    const state = createInitialState(), total = TERRAIN_STAGE_HEALTH.slice(0, 4).reduce<number>((sum, health) => sum + health, 0);
    damageTerrainTile(state, 12, total);
    expect(state.terrain[12]).toEqual({ stage: 4, health: 0 });
  });

  it("matches the established campaign durability budget", () => {
    const legacyTotal = LAYERS.reduce((sum, layer) => sum + Array.from({ length: layer.blocks }, (_, index) => blockHealth(layer, index)).reduce((layerSum, health) => layerSum + health, 0), 0);
    expect(Math.abs(campaignTerrainHealth() - legacyTotal) / legacyTotal).toBeLessThan(.00001);
    expect(terrainRemainingHealth(createTerrain())).toBe(campaignTerrainHealth());
  });

  it("migrates an old deep save into partially excavated terrain", () => {
    const migrated = normalizeState({ version: 5, layerIndex: 3, blockIndex: 0, blockHealth: blockHealth(LAYERS[3], 0) });
    expect(terrainRemainingHealth(migrated.terrain)).toBeLessThan(campaignTerrainHealth());
    expect(migrated.terrain.some((tile) => tile.stage > 0)).toBe(true);
    expect(migrated.terrain.some((tile) => tile.stage < 4)).toBe(true);
  });

  it("routes automatic damage through the preferred tile and advances after it empties", () => {
    const state = createInitialState(), firstTileHealth = terrainRemainingHealth([state.terrain[5]]);
    const consumed = damageTerrainAutomatically(state, firstTileHealth + 10, 5);
    expect(consumed).toBe(firstTileHealth + 10); expect(state.terrain[5].stage).toBe(4); expect(state.terrain[6].health).toBe(TERRAIN_STAGE_HEALTH[0] - 10); expect(state.terrainCursor).toBe(6);
  });
});
