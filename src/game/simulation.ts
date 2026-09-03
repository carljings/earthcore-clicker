import { EVENTS, LAYERS, RELIC_FRAGMENTS, TREASURES } from "./content";
import { blockHealth, getCollectionBonuses, getStats } from "./math";
import { createInitialState } from "./state";
import { damageTerrainAutomatically, damageTerrainTile, emptyTerrain, isTerrainTileDepleted, terrainTileRemainingHealth } from "./terrain";
import type { AutoStrikeTarget, CacheChoice, EventChoice, GameState, RelicFragmentDefinition, RunModifier, TreasureDefinition, TreasureId } from "./types";

type RandomSource = () => number;

export function dealDamage(state: GameState, amount: number, isManual = false, random: RandomSource = Math.random): number {
  if (state.layerIndex >= LAYERS.length || amount <= 0 || !Number.isFinite(amount)) return 0;
  const eventMultiplier = state.activeEvent === "磁暴前兆" && isManual ? 2 : 1;
  let remaining = amount * eventMultiplier, dealt = 0;
  while (remaining > 0 && state.layerIndex < LAYERS.length) {
    const wasAwaiting = state.awaitingDescent, hit = Math.min(state.blockHealth, remaining); state.blockHealth -= hit; remaining -= hit; dealt += hit;
    if (state.blockHealth <= 0) { completeBlock(state, random); if (!wasAwaiting && state.awaitingDescent) remaining = 0; }
  }
  if (isManual) state.combo = Math.min(40, state.combo + 1);
  return dealt;
}

export function manualDrill(state: GameState, random: RandomSource = Math.random, aimMultiplier = 1, tileIndex = state.terrainCursor): number {
  const mirrorTerrain = !state.awaitingDescent;
  if (mirrorTerrain && isTerrainTileDepleted(state, tileIndex)) return 0;
  const stats = getStats(state), critical = random() < stats.critChance;
  const requestedDamage = stats.clickDamage * Math.max(1, aimMultiplier) * (critical ? stats.criticalMultiplier : 1), damage = mirrorTerrain ? Math.min(requestedDamage, terrainTileRemainingHealth(state.terrain[tileIndex])) : requestedDamage, dealt = dealDamage(state, damage, true, random);
  if (dealt <= 0) return 0;
  state.dirt += Math.max(1, Math.round(stats.dirtMultiplier * Math.max(1, aimMultiplier))); if (mirrorTerrain) damageTerrainTile(state, tileIndex, dealt); state.terrainCursor = tileIndex;
  if (state.layerIndex >= LAYERS.length) emptyTerrain(state);
  return dealt;
}

export function advanceTime(state: GameState, seconds: number, random: RandomSource = Math.random, strikeTargets?: readonly AutoStrikeTarget[]): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  state.combo = Math.max(0, state.combo - seconds * .85 * Math.max(.35, 1 - state.skills.comboGuard * .12)); state.eventSeconds = Math.max(0, state.eventSeconds - seconds);
  state.boosts.damage = Math.max(0, state.boosts.damage - seconds); state.boosts.yield = Math.max(0, state.boosts.yield - seconds); state.boosts.find = Math.max(0, state.boosts.find - seconds);
  if (state.eventSeconds === 0) state.activeEvent = null;
  const automaticDamage = getStats(state).autoDamage * seconds;
  if (strikeTargets === undefined) {
    const mirrorTerrain = !state.awaitingDescent, dealt = dealDamage(state, automaticDamage, false, random); if (mirrorTerrain) damageTerrainAutomatically(state, dealt);
  } else {
    const startedAwaiting = state.awaitingDescent;
    for (const target of strikeTargets) {
      if (!Number.isFinite(target.weight) || target.weight <= 0 || state.layerIndex >= LAYERS.length) continue;
      const mirrorTerrain = !state.awaitingDescent;
      if (mirrorTerrain && isTerrainTileDepleted(state, target.tileIndex)) continue;
      const requested = automaticDamage * target.weight, damage = mirrorTerrain ? Math.min(requested, terrainTileRemainingHealth(state.terrain[target.tileIndex])) : requested;
      const dealt = dealDamage(state, damage, false, random); if (mirrorTerrain && dealt > 0) { damageTerrainTile(state, target.tileIndex, dealt); state.terrainCursor = target.tileIndex; }
      if (!startedAwaiting && state.awaitingDescent) break;
    }
  }
  if (state.layerIndex >= LAYERS.length) emptyTerrain(state);
}

function completeBlock(state: GameState, random: RandomSource): void {
  const layer = LAYERS[state.layerIndex], stats = getStats(state), eventYield = state.activeEvent === "化石富集" ? 1.5 : 1;
  state.dirt += Math.round(layer.dirt * stats.dirtMultiplier * eventYield); state.runStats.blocksBroken += 1;
  maybeFindTreasure(state, random); maybeDiscoverRelic(state, random);
  if (random() < stats.cacheChance) state.sealedCaches += 1;
  if (state.awaitingDescent) { state.blockHealth = Math.ceil(blockHealth(layer, layer.blocks - 1) * 1.25); return; }
  state.blockIndex += 1; state.combo = Math.max(0, state.combo - 2);
  if (state.blockIndex < layer.blocks) { state.blockHealth = blockHealth(layer, state.blockIndex); return; }
  if (state.layerIndex === LAYERS.length - 1) { guaranteeLayerTreasure(state); guaranteeLayerRelic(state); state.sealedCaches += 2; state.layerIndex = LAYERS.length; state.blockIndex = 0; state.blockHealth = 0; state.awaitingDescent = false; state.runStats.layersCleared += 1; return; }
  state.blockIndex = layer.blocks - 1; state.awaitingDescent = true; state.blockHealth = Math.ceil(blockHealth(layer, state.blockIndex) * 1.25); state.runStats.layersCleared += 1; state.sealedCaches += 1; guaranteeLayerTreasure(state); guaranteeLayerRelic(state);
}

export function maybeDiscoverRelic(state: GameState, random: RandomSource = Math.random): RelicFragmentDefinition | null {
  const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex === state.layerIndex); if (!relic || state.relicFragments.includes(relic.id)) return null;
  const chance = .018 + state.workers.archivist * .006 + state.skills.archaeology * .008; if (random() >= chance) return null;
  state.relicFragments.push(relic.id); return relic;
}

export function guaranteeLayerRelic(state: GameState, layerIndex = state.layerIndex): RelicFragmentDefinition | null {
  const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex === layerIndex); if (!relic || state.relicFragments.includes(relic.id)) return null;
  state.relicFragments.push(relic.id); return relic;
}

function maybeFindTreasure(state: GameState, random: RandomSource): void {
  if (random() >= getStats(state).findChance) return;
  addTreasure(state, chooseTreasure(state, random));
}

function chooseTreasure(state: GameState, random: RandomSource, rareBias = 0): TreasureDefinition {
  const pool = TREASURES.filter((entry) => entry.minLayer === Math.min(state.layerIndex, LAYERS.length - 1));
  const bias = Math.min(.34, rareBias + state.skills.archaeology * .018 + state.skills.rareMap * .025 + state.workers.archivist * .012);
  const roll = random();
  const index = roll < .025 + bias * .35 ? 3 : roll < .12 + bias ? 2 : roll < .4 + bias ? 1 : 0;
  return pool[index];
}

function addTreasure(state: GameState, entry: TreasureDefinition): void {
  state.inventory[entry.id] += 1; if (!state.discoveries.includes(entry.id)) state.discoveries.push(entry.id);
}

function guaranteeLayerTreasure(state: GameState): void {
  const pool = TREASURES.filter((entry) => entry.minLayer === state.layerIndex); addTreasure(state, pool[1]); addTreasure(state, pool[2]);
}

export function openCache(state: GameState, choice: CacheChoice, random: RandomSource = Math.random): string | null {
  if (state.sealedCaches <= 0) return null;
  state.sealedCaches -= 1; state.runStats.cachesOpened += 1;
  if (choice === "power") { state.boosts.damage = Math.max(state.boosts.damage, 60); return "超载协议：60 秒内全部伤害 ×2"; }
  if (choice === "wealth") { const reward = Math.round(LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)].dirt * 18 * (1 + state.layerIndex * .15) * (1 + state.skills.cacheYield * .25)); state.dirt += reward; state.boosts.yield = Math.max(state.boosts.yield, 45); return `物资协议：获得 ${reward.toLocaleString("zh-CN")} 泥土，45 秒产量提高`; }
  state.boosts.find = Math.max(state.boosts.find, 75); const treasure = chooseTreasure(state, random, .22); addTreasure(state, treasure); return `勘探协议：获得 ${treasure.name}，75 秒内寻宝率提高`;
}

export function calibrateCache(state: GameState, score: number, random: RandomSource = Math.random): string | null {
  if (state.sealedCaches <= 0) return null;
  state.sealedCaches -= 1; state.runStats.cachesOpened += 1; const accuracy = Math.max(0, Math.min(1, score));
  if (accuracy >= .85) { const first = chooseTreasure(state, random, .38), second = chooseTreasure(state, random, .3); addTreasure(state, first); addTreasure(state, second); state.boosts.damage = Math.max(state.boosts.damage, 90); state.boosts.find = Math.max(state.boosts.find, 90); return `完美校准：获得 ${first.name}、${second.name}，90 秒超载与勘探强化`; }
  if (accuracy >= .55) { const treasure = chooseTreasure(state, random, .2); addTreasure(state, treasure); state.boosts.find = Math.max(state.boosts.find, 60); return `校准成功：获得 ${treasure.name}，60 秒寻宝强化`; }
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)], fallback = Math.round(layer.dirt * 8); state.dirt += fallback; return `校准偏移：回收 ${fallback.toLocaleString("zh-CN")} 泥土`;
}

export function resolveEvent(state: GameState, choice: EventChoice, random: RandomSource = Math.random): string | null {
  if (!state.activeEvent || state.eventSeconds <= 0) return null;
  const eventName = state.activeEvent; state.activeEvent = null; state.eventSeconds = 0;
  if (choice === "secure") { const item = TREASURES.find((entry) => entry.minLayer === Math.min(state.layerIndex, LAYERS.length - 1) && entry.rarity === "普通")!; addTreasure(state, item); return `已封存 ${eventName}：获得 ${item.name}`; }
  if (random() < .68) { const item = chooseTreasure(state, random, .3); addTreasure(state, item); state.sealedCaches += 1; state.boosts.damage = Math.max(state.boosts.damage, 30); return `超限成功：获得 ${item.name}、异常容器和 30 秒超载`; }
  state.blockHealth = Math.ceil(state.blockHealth * 1.2); return `超限失败：${eventName} 扰动岩层，当前岩块耐久提高 20%`;
}

export function decodeEvent(state: GameState, success: boolean, random: RandomSource = Math.random): string | null {
  if (!state.activeEvent || state.eventSeconds <= 0) return null;
  const eventName = state.activeEvent; state.activeEvent = null; state.eventSeconds = 0;
  if (success) { const treasure = chooseTreasure(state, random, .36); addTreasure(state, treasure); state.sealedCaches += 2; state.boosts.yield = Math.max(state.boosts.yield, 75); return `频谱解码成功：获得 ${treasure.name}、2 个异常容器和 75 秒产量强化`; }
  state.blockHealth = Math.ceil(state.blockHealth * 1.1); return `频谱错位：${eventName} 消散，当前岩块耐久提高 10%`;
}

export function descend(state: GameState): boolean {
  if (!state.awaitingDescent || state.layerIndex >= LAYERS.length - 1) return false;
  state.layerIndex += 1; state.blockIndex = 0; state.awaitingDescent = false; state.blockHealth = blockHealth(LAYERS[state.layerIndex], 0);
  state.activeEvent = EVENTS[(state.layerIndex - 1) % EVENTS.length]; state.eventSeconds = (18 + state.tools.capacitor * 3) * (1 + getCollectionBonuses(state).event) * (state.runModifier === "volatile" ? 1.65 : 1); return true;
}

export function sellAll(state: GameState): number {
  const stats = getStats(state), value = stats.inventoryValue; if (value <= 0) return 0;
  state.dirt += value; state.runStats.itemsSold += stats.inventoryCount;
  for (const entry of TREASURES) state.inventory[entry.id] = 0;
  return value;
}

export function estimateOffline(state: GameState, seconds: number): { seconds: number; dirt: number; treasures: number } {
  const capped = Math.max(0, Math.min(8 * 60 * 60, Math.floor(seconds))), stats = getStats(state);
  if (capped === 0 || stats.autoDamage <= 0 || stats.atCore) return { seconds: capped, dirt: 0, treasures: 0 };
  const beforeDirt = state.dirt, beforeItems = stats.inventoryCount; let remaining = capped, guard = 10_000;
  while (remaining > 0 && state.layerIndex < LAYERS.length && guard-- > 0) { const damage = Math.max(.01, getStats(state).autoDamage), slice = Math.min(remaining, Math.max(.001, state.blockHealth / damage)); advanceTime(state, slice); remaining -= slice; }
  return { seconds: capped, dirt: state.dirt - beforeDirt, treasures: getStats(state).inventoryCount - beforeItems };
}

export function prestige(state: GameState, now = Date.now()): { state: GameState; earned: number } | null {
  if (state.layerIndex < LAYERS.length) return null;
  const earned = Math.max(3, 3 + Math.floor(state.discoveries.length / 6) + Math.floor(state.coresReached / 2));
  const next = createInitialState(now), modifiers: RunModifier[] = ["abundant", "fractured", "volatile"]; next.coreData = state.coreData + earned; next.research = { ...state.research }; next.discoveries = [...state.discoveries] as TreasureId[]; next.equipped = [...state.equipped]; next.badges = [...state.badges]; next.relicFragments = [...state.relicFragments]; next.coresReached = state.coresReached + 1; next.runModifier = modifiers[state.coresReached % modifiers.length];
  return { state: next, earned };
}
