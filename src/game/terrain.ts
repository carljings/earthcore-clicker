import { LAYERS } from "./content";
import { blockHealth } from "./math";
import type { GameState, RunRules, TerrainStage, TerrainTile } from "./types";

export const TERRAIN_TILE_COUNT = 140;
const CLASSIC_STAGE_HEALTH = [12, 160, 4200, 232640, 0] as const;
const deepBudget = LAYERS.reduce((sum, layer) => sum + Array.from({ length: layer.blocks }, (_, index) => blockHealth(layer, index, 2)).reduce((total, health) => total + health, 0), 0);
// Whole-number surplus prevents floating point residue stranding the last chapter after every cell is empty.
export const TERRAIN_STAGE_HEALTH = [480, 64_000, 1_200_000, Math.ceil(deepBudget / TERRAIN_TILE_COUNT) + 1 - 480 - 64_000 - 1_200_000, 0] as const;
export const getTerrainStageHealth = (runRules: RunRules = 2): readonly number[] => runRules === 1 ? CLASSIC_STAGE_HEALTH : TERRAIN_STAGE_HEALTH;
const maximumEventDurability = (runRules: RunRules) => LAYERS.slice(1).reduce((sum, layer) => sum + Math.ceil(Math.ceil(blockHealth(layer, layer.blocks - 1, runRules) * 1.25) * .2), 0);

export interface TerrainDamageResult { consumed: number; stagesCleared: number; emptied: boolean; }

export function createTerrain(runRules: RunRules = 2): TerrainTile[] {
  return Array.from({ length: TERRAIN_TILE_COUNT }, () => ({ stage: 0 as TerrainStage, health: getTerrainStageHealth(runRules)[0] }));
}

export function normalizeTerrain(value: unknown, runRules: RunRules = 2): TerrainTile[] | null {
  if (!Array.isArray(value) || value.length !== TERRAIN_TILE_COUNT) return null;
  const terrain: TerrainTile[] = [], eventBudget = maximumEventDurability(runRules);
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object") return null;
    const stage = Number((candidate as Partial<TerrainTile>).stage), health = Number((candidate as Partial<TerrainTile>).health);
    if (!Number.isInteger(stage) || stage < 0 || stage > 4 || !Number.isFinite(health)) return null;
    terrain.push(stage === 4 ? { stage: 4, health: 0 } : { stage: stage as TerrainStage, health: Math.max(.01, Math.min(getTerrainStageHealth(runRules)[stage] + eventBudget, health)) });
  }
  return terrain;
}

export function createTerrainFromProgress(progress: number, runRules: RunRules = 2): TerrainTile[] {
  const terrain = createTerrain(runRules), damage = campaignTerrainHealth(runRules) * Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0)), perTile = damage / TERRAIN_TILE_COUNT;
  for (const tile of terrain) damageTile(tile, perTile, getTerrainStageHealth(runRules));
  return terrain;
}

export function campaignTerrainHealth(runRules: RunRules = 2): number {
  return TERRAIN_TILE_COUNT * getTerrainStageHealth(runRules).slice(0, 4).reduce<number>((sum, health) => sum + health, 0);
}

export function terrainRemainingHealth(terrain: TerrainTile[], runRules: RunRules = 2): number {
  return terrain.reduce((sum, tile) => sum + Math.max(0, tile.health) + getTerrainStageHealth(runRules).slice(tile.stage + 1, 4).reduce<number>((stageSum, health) => stageSum + health, 0), 0);
}

export function terrainTileRemainingHealth(tile: TerrainTile | undefined, runRules: RunRules = 2): number {
  return tile ? terrainRemainingHealth([tile], runRules) : 0;
}

export function isTerrainTileDepleted(state: GameState, tileIndex: number): boolean {
  return state.terrain[Math.max(0, Math.min(TERRAIN_TILE_COUNT - 1, Math.floor(tileIndex)))]?.stage === 4;
}

export function damageTerrainTile(state: GameState, tileIndex: number, amount: number): TerrainDamageResult {
  const index = Math.max(0, Math.min(TERRAIN_TILE_COUNT - 1, Math.floor(tileIndex))), tile = state.terrain[index];
  if (!tile || tile.stage >= 4 || !Number.isFinite(amount) || amount <= 0) return { consumed: 0, stagesCleared: 0, emptied: tile?.stage === 4 };
  return damageTile(tile, amount, getTerrainStageHealth(state.runRules));
}

export function damageTerrainAutomatically(state: GameState, amount: number, preferredTileIndex?: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  let remaining = amount, consumed = 0, cursor = Number.isFinite(preferredTileIndex) ? Math.floor(preferredTileIndex!) : state.terrainCursor, guard = TERRAIN_TILE_COUNT * 2;
  while (remaining > 0 && guard-- > 0) {
    const index = nextDiggableTile(state.terrain, cursor); if (index < 0) break;
    const result = damageTerrainTile(state, index, remaining); consumed += result.consumed; remaining -= result.consumed; cursor = result.emptied ? (index + 1) % TERRAIN_TILE_COUNT : index;
    if (result.consumed <= 0) break;
  }
  state.terrainCursor = nextDiggableTile(state.terrain, cursor); if (state.terrainCursor < 0) state.terrainCursor = 0;
  return consumed;
}

export function emptyTerrain(state: GameState): void {
  for (const tile of state.terrain) { tile.stage = 4; tile.health = 0; }
  state.terrainCursor = 0;
}

export function reinforceTerrain(state: GameState, amount: number): void {
  const index = nextDiggableTile(state.terrain, state.terrainCursor);
  if (index >= 0) state.terrain[index].health += amount;
}

export function restoreExhaustedTerrain(state: GameState): void {
  if (state.layerIndex >= LAYERS.length || state.terrain.some((tile) => tile.stage < 4)) return;
  // Failed events add chapter durability beyond the original field budget. Repair
  // only the resulting dead end, including saves made before this repair existed.
  let remaining = state.awaitingDescent ? 0 : state.blockHealth;
  for (let layerIndex = state.layerIndex; layerIndex < LAYERS.length; layerIndex += 1) {
    const layer = LAYERS[layerIndex], firstBlock = layerIndex === state.layerIndex ? state.awaitingDescent ? layer.blocks : state.blockIndex + 1 : 0;
    for (let blockIndex = firstBlock; blockIndex < layer.blocks; blockIndex += 1) remaining += blockHealth(layer, blockIndex, state.runRules);
  }
  remaining = Math.ceil(remaining);
  const stageHealth = getTerrainStageHealth(state.runRules);
  for (let offset = 0; offset < TERRAIN_TILE_COUNT && remaining > 0; offset += 1) {
    const tile = state.terrain[(state.terrainCursor + offset) % TERRAIN_TILE_COUNT];
    while (remaining > 0) {
      const restored = Math.min(remaining, stageHealth[tile.stage] - tile.health); tile.health += restored; remaining -= restored;
      if (remaining <= 0 || tile.stage === 0) break;
      tile.stage = (tile.stage - 1) as TerrainStage; tile.health = 0;
    }
  }
}

function nextDiggableTile(terrain: TerrainTile[], start: number): number {
  const origin = ((Math.floor(start) % TERRAIN_TILE_COUNT) + TERRAIN_TILE_COUNT) % TERRAIN_TILE_COUNT;
  for (let offset = 0; offset < TERRAIN_TILE_COUNT; offset += 1) { const index = (origin + offset) % TERRAIN_TILE_COUNT; if (terrain[index]?.stage !== 4) return index; }
  return -1;
}

function damageTile(tile: TerrainTile, amount: number, stageHealth: readonly number[]): TerrainDamageResult {
  let remaining = amount, consumed = 0, stagesCleared = 0;
  while (remaining > 0 && tile.stage < 4) {
    const hit = Math.min(tile.health, remaining); tile.health -= hit; remaining -= hit; consumed += hit;
    if (tile.health > 0) break;
    tile.stage = Math.min(4, tile.stage + 1) as TerrainStage; stagesCleared += 1; tile.health = stageHealth[tile.stage];
  }
  return { consumed, stagesCleared, emptied: tile.stage === 4 };
}
