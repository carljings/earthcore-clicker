import type { GameState, TerrainStage, TerrainTile } from "./types";

export const TERRAIN_TILE_COUNT = 140;
export const TERRAIN_STAGE_HEALTH = [12, 160, 4200, 232640, 0] as const;

export interface TerrainDamageResult { consumed: number; stagesCleared: number; emptied: boolean; }

export function createTerrain(): TerrainTile[] {
  return Array.from({ length: TERRAIN_TILE_COUNT }, () => ({ stage: 0 as TerrainStage, health: TERRAIN_STAGE_HEALTH[0] }));
}

export function normalizeTerrain(value: unknown): TerrainTile[] | null {
  if (!Array.isArray(value) || value.length !== TERRAIN_TILE_COUNT) return null;
  const terrain: TerrainTile[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object") return null;
    const stage = Number((candidate as Partial<TerrainTile>).stage), health = Number((candidate as Partial<TerrainTile>).health);
    if (!Number.isInteger(stage) || stage < 0 || stage > 4 || !Number.isFinite(health)) return null;
    terrain.push(stage === 4 ? { stage: 4, health: 0 } : { stage: stage as TerrainStage, health: Math.max(.01, Math.min(TERRAIN_STAGE_HEALTH[stage], health)) });
  }
  return terrain;
}

export function createTerrainFromProgress(progress: number): TerrainTile[] {
  const terrain = createTerrain(), damage = campaignTerrainHealth() * Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0)), perTile = damage / TERRAIN_TILE_COUNT;
  for (const tile of terrain) damageTile(tile, perTile);
  return terrain;
}

export function campaignTerrainHealth(): number {
  return TERRAIN_TILE_COUNT * TERRAIN_STAGE_HEALTH.slice(0, 4).reduce<number>((sum, health) => sum + health, 0);
}

export function terrainRemainingHealth(terrain: TerrainTile[]): number {
  return terrain.reduce((sum, tile) => sum + Math.max(0, tile.health) + TERRAIN_STAGE_HEALTH.slice(tile.stage + 1, 4).reduce<number>((stageSum, health) => stageSum + health, 0), 0);
}

export function terrainTileRemainingHealth(tile: TerrainTile | undefined): number {
  return tile ? terrainRemainingHealth([tile]) : 0;
}

export function isTerrainTileDepleted(state: GameState, tileIndex: number): boolean {
  return state.terrain[Math.max(0, Math.min(TERRAIN_TILE_COUNT - 1, Math.floor(tileIndex)))]?.stage === 4;
}

export function damageTerrainTile(state: GameState, tileIndex: number, amount: number): TerrainDamageResult {
  const index = Math.max(0, Math.min(TERRAIN_TILE_COUNT - 1, Math.floor(tileIndex))), tile = state.terrain[index];
  if (!tile || tile.stage >= 4 || !Number.isFinite(amount) || amount <= 0) return { consumed: 0, stagesCleared: 0, emptied: tile?.stage === 4 };
  return damageTile(tile, amount);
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

function nextDiggableTile(terrain: TerrainTile[], start: number): number {
  const origin = ((Math.floor(start) % TERRAIN_TILE_COUNT) + TERRAIN_TILE_COUNT) % TERRAIN_TILE_COUNT;
  for (let offset = 0; offset < TERRAIN_TILE_COUNT; offset += 1) { const index = (origin + offset) % TERRAIN_TILE_COUNT; if (terrain[index]?.stage !== 4) return index; }
  return -1;
}

function damageTile(tile: TerrainTile, amount: number): TerrainDamageResult {
  let remaining = amount, consumed = 0, stagesCleared = 0;
  while (remaining > 0 && tile.stage < 4) {
    const hit = Math.min(tile.health, remaining); tile.health -= hit; remaining -= hit; consumed += hit;
    if (tile.health > 0) break;
    tile.stage = Math.min(4, tile.stage + 1) as TerrainStage; stagesCleared += 1; tile.health = TERRAIN_STAGE_HEALTH[tile.stage];
  }
  return { consumed, stagesCleared, emptied: tile.stage === 4 };
}
