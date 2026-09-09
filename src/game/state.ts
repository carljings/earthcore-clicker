import { BADGES, CONTRACTS, EVENTS, LAYERS, RELIC_FRAGMENTS, SKILLS, TREASURES } from "./content";
import { hasWon } from "./finale";
import { blockHealth } from "./math";
import { createTerrain, createTerrainFromProgress, normalizeTerrain, restoreExhaustedTerrain } from "./terrain";
import type { BadgeId, ContractId, GameState, RelicFragmentId, ResearchId, RunModifier, SkillId, ToolId, TreasureId, WorkerId } from "./types";

export const SAVE_VERSION = 8;
const MAX_LEVEL = 10_000;
const zeroRecord = <T extends string>(keys: readonly T[]): Record<T, number> => Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;
const numberLevel = (value: unknown, max = MAX_LEVEL) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value))) : 0;
const LEGACY_DISCOVERIES: Record<string, TreasureId> = { "琥珀根脉": "amber", "螺旋化石": "fossil", "橄榄石簇": "olivineEgg", "尖晶石晶格": "spinel", "熔岩透镜": "mantleGlass", "磁性涡环": "magneticInk" };
type UnknownRecord = Record<string, unknown>;
const record = (value: unknown): UnknownRecord => value && typeof value === "object" ? value as UnknownRecord : {};

export function createInitialState(now = Date.now()): GameState {
  return {
    version: SAVE_VERSION, runRules: 2, dirt: 0, coreData: 0, layerIndex: 0, blockIndex: 0, blockHealth: blockHealth(LAYERS[0], 0), awaitingDescent: false, combo: 0, terrain: createTerrain(), terrainCursor: 0,
    tools: zeroRecord<ToolId>(["striker", "resonator", "scanner", "breaker", "capacitor", "extractor"]),
    workers: zeroRecord<WorkerId>(["crawler", "sporeling", "golem", "rootkeeper", "badger", "hauler", "surveyor", "engineer", "archivist"]),
    skills: zeroRecord<SkillId>(SKILLS.map((skill) => skill.id as SkillId)),
    research: zeroRecord<ResearchId>(["drive", "automation", "geology"]),
    inventory: zeroRecord<TreasureId>(TREASURES.map((entry) => entry.id)), discoveries: [], equipped: [], sealedCaches: 0,
    boosts: { damage: 0, yield: 0, find: 0 }, runStats: { blocksBroken: 0, itemsSold: 0, purchases: 0, cachesOpened: 0, layersCleared: 0, commandsUsed: 0 }, claimedContracts: [], badges: [], relicFragments: [],
    runModifier: "standard", activeEvent: null, eventSeconds: 0, coresReached: 0, lastSavedAt: now
  };
}

export function normalizeState(candidate: Partial<GameState>, now?: number): GameState;
export function normalizeState(candidate: UnknownRecord, now?: number): GameState;
export function normalizeState(candidate: Partial<GameState> & UnknownRecord, now = Date.now()): GameState {
  const runRules = candidate.runRules === 2 || Object.keys(candidate).length === 0 ? 2 : 1;
  const initial = createInitialState(now), oldUpgrades = record(candidate.upgrades), oldDevices = record(candidate.devices), oldResearch = record(candidate.research), incomingTools = record(candidate.tools), incomingWorkers = record(candidate.workers), incomingSkills = record(candidate.skills), incomingInventory = record(candidate.inventory), incomingBoosts = record(candidate.boosts), incomingRunStats = record(candidate.runStats), incomingTerrain = normalizeTerrain(candidate.terrain, runRules);
  const migrated: GameState = {
    ...initial, runRules,
    dirt: typeof candidate.dirt === "number" ? candidate.dirt : 0, coreData: typeof candidate.coreData === "number" ? candidate.coreData : 0,
    layerIndex: numberLevel(candidate.layerIndex, LAYERS.length), blockIndex: numberLevel(candidate.blockIndex), blockHealth: typeof candidate.blockHealth === "number" ? candidate.blockHealth : initial.blockHealth,
    awaitingDescent: candidate.awaitingDescent === true, combo: typeof candidate.combo === "number" ? candidate.combo : 0, terrain: createTerrain(runRules), terrainCursor: numberLevel(candidate.terrainCursor, 139),
    tools: { striker: numberLevel(incomingTools.striker ?? oldUpgrades.impact), resonator: numberLevel(incomingTools.resonator ?? oldUpgrades.resonance), scanner: numberLevel(incomingTools.scanner ?? oldUpgrades.conveyor), breaker: numberLevel(incomingTools.breaker), capacitor: numberLevel(incomingTools.capacitor), extractor: numberLevel(incomingTools.extractor) },
    workers: { crawler: numberLevel(incomingWorkers.crawler ?? oldDevices.drone), sporeling: numberLevel(incomingWorkers.sporeling), golem: numberLevel(incomingWorkers.golem), rootkeeper: numberLevel(incomingWorkers.rootkeeper), badger: numberLevel(incomingWorkers.badger), hauler: numberLevel(incomingWorkers.hauler ?? oldDevices.belt), surveyor: numberLevel(incomingWorkers.surveyor ?? oldDevices.cooling), engineer: numberLevel(incomingWorkers.engineer), archivist: numberLevel(incomingWorkers.archivist) },
    skills: zeroRecord<SkillId>(SKILLS.map((skill) => skill.id as SkillId)),
    research: { drive: numberLevel(oldResearch.drive ?? oldResearch.calibration, 100), automation: numberLevel(oldResearch.automation ?? oldResearch.thermal, 100), geology: numberLevel(oldResearch.geology ?? oldResearch.seismic, 100) },
    inventory: zeroRecord<TreasureId>(TREASURES.map((entry) => entry.id)),
    discoveries: Array.isArray(candidate.discoveries) ? candidate.discoveries.map((entry) => typeof entry === "string" ? LEGACY_DISCOVERIES[entry] ?? entry : "").filter((entry): entry is TreasureId => TREASURES.some((item) => item.id === entry)) : [],
    equipped: Array.isArray(candidate.equipped) ? candidate.equipped.filter((entry): entry is TreasureId => typeof entry === "string" && TREASURES.some((item) => item.id === entry)).slice(0, 3) : [],
    sealedCaches: numberLevel(candidate.sealedCaches, Number.MAX_SAFE_INTEGER),
    boosts: { damage: Math.max(0, Number(incomingBoosts.damage) || 0), yield: Math.max(0, Number(incomingBoosts.yield) || 0), find: Math.max(0, Number(incomingBoosts.find) || 0) },
    runStats: { blocksBroken: numberLevel(incomingRunStats.blocksBroken, Number.MAX_SAFE_INTEGER), itemsSold: numberLevel(incomingRunStats.itemsSold, Number.MAX_SAFE_INTEGER), purchases: numberLevel(incomingRunStats.purchases, Number.MAX_SAFE_INTEGER), cachesOpened: numberLevel(incomingRunStats.cachesOpened, Number.MAX_SAFE_INTEGER), layersCleared: numberLevel(incomingRunStats.layersCleared, LAYERS.length), commandsUsed: numberLevel(incomingRunStats.commandsUsed, Number.MAX_SAFE_INTEGER) },
    claimedContracts: Array.isArray(candidate.claimedContracts) ? candidate.claimedContracts.filter((entry): entry is ContractId => typeof entry === "string" && CONTRACTS.some((contract) => contract.id === entry)) : [],
    badges: Array.isArray(candidate.badges) ? candidate.badges.filter((entry): entry is BadgeId => typeof entry === "string" && BADGES.some((badge) => badge.id === entry)) : [],
    relicFragments: Array.isArray(candidate.relicFragments) ? candidate.relicFragments.filter((entry): entry is RelicFragmentId => typeof entry === "string" && RELIC_FRAGMENTS.some((relic) => relic.id === entry)) : [],
    runModifier: (["standard", "abundant", "fractured", "volatile"] as RunModifier[]).includes(candidate.runModifier as RunModifier) ? candidate.runModifier as RunModifier : "standard",
    activeEvent: EVENTS.includes(candidate.activeEvent as (typeof EVENTS)[number]) ? candidate.activeEvent as string : null,
    eventSeconds: typeof candidate.eventSeconds === "number" ? candidate.eventSeconds : 0, coresReached: numberLevel(candidate.coresReached, 1_000_000), lastSavedAt: typeof candidate.lastSavedAt === "number" ? candidate.lastSavedAt : now
  };
  for (const skill of SKILLS) migrated.skills[skill.id as SkillId] = numberLevel(incomingSkills[skill.id]);
  const incomingVersion = typeof candidate.version === "number" ? candidate.version : 0;
  if (incomingVersion < 6 && migrated.relicFragments.length === 0) {
    const clearedLayers = Math.min(RELIC_FRAGMENTS.length, Math.max(migrated.runStats.layersCleared, migrated.layerIndex + (migrated.awaitingDescent ? 1 : 0)));
    migrated.relicFragments = RELIC_FRAGMENTS.filter((relic) => relic.layerIndex < clearedLayers).map((relic) => relic.id);
  }
  for (const entry of TREASURES) migrated.inventory[entry.id] = numberLevel(incomingInventory[entry.id], Number.MAX_SAFE_INTEGER);
  migrated.equipped = migrated.equipped.filter((id) => migrated.discoveries.includes(id));
  if (![migrated.dirt, migrated.coreData, migrated.layerIndex, migrated.blockIndex, migrated.blockHealth, migrated.combo, migrated.eventSeconds, migrated.lastSavedAt].every(Number.isFinite)) return initial;
  migrated.dirt = Math.max(0, migrated.dirt); migrated.coreData = numberLevel(migrated.coreData, 1_000_000); migrated.combo = Math.max(0, Math.min(40, migrated.combo)); migrated.eventSeconds = Math.max(0, Math.min(120, migrated.eventSeconds)); migrated.lastSavedAt = Math.max(0, Math.floor(migrated.lastSavedAt));
  // Previous runs stopped at core contact before the final skill could be bought.
  if (migrated.layerIndex === LAYERS.length && !hasWon(migrated)) {
    migrated.layerIndex = LAYERS.length - 1; migrated.blockIndex = LAYERS[migrated.layerIndex].blocks - 1; migrated.awaitingDescent = true;
    migrated.blockHealth = Math.ceil(blockHealth(LAYERS[migrated.layerIndex], migrated.blockIndex, runRules) * 1.25);
  }
  // Each chapter has at most one event, whose failure can add 20% durability.
  if (migrated.layerIndex < LAYERS.length) { const layer = LAYERS[migrated.layerIndex]; migrated.blockIndex = Math.min(layer.blocks - 1, migrated.blockIndex); const maxHp = Math.ceil(blockHealth(layer, migrated.blockIndex, runRules) * (migrated.awaitingDescent ? 1.25 : 1)); migrated.blockHealth = Math.max(.01, Math.min(Math.ceil(maxHp * 1.2), migrated.blockHealth)); }
  else { migrated.blockHealth = 0; migrated.awaitingDescent = false; }
  migrated.terrain = incomingTerrain ?? createTerrainFromProgress(legacyCampaignProgress(migrated), runRules);
  restoreExhaustedTerrain(migrated);
  return migrated;
}

function legacyCampaignProgress(state: GameState): number {
  const layerHealth = (layerIndex: number) => Array.from({ length: LAYERS[layerIndex].blocks }, (_, index) => blockHealth(LAYERS[layerIndex], index, state.runRules)).reduce((sum, health) => sum + health, 0), total = LAYERS.reduce((sum, _layer, index) => sum + layerHealth(index), 0);
  if (state.layerIndex >= LAYERS.length) return 1;
  let completed = 0;
  for (let layerIndex = 0; layerIndex < state.layerIndex; layerIndex += 1) completed += layerHealth(layerIndex);
  const layer = LAYERS[state.layerIndex];
  if (state.awaitingDescent) completed += layerHealth(state.layerIndex);
  else { for (let blockIndex = 0; blockIndex < state.blockIndex; blockIndex += 1) completed += blockHealth(layer, blockIndex, state.runRules); completed += Math.max(0, blockHealth(layer, state.blockIndex, state.runRules) - state.blockHealth); }
  return Math.max(0, Math.min(1, completed / total));
}
