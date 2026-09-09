import { EVENTS, EVENT_PUSH_SUCCESS_CHANCE, LAYERS, RELIC_FRAGMENTS, TREASURES } from "./content";
import { blockHealth, boostEffectValue, canExtendFindBoost, getCollectionBonuses, getInventoryCapacity, getLayerDirt, getStats } from "./math";
import { getAutomaticMiningBaseIncome, getBlockDirtReward, getCacheWealthReward, getManualMiningBaseIncome, getProgressMiningIncome, MINING_PROGRESS_SHARE } from "./mining-income";
import { createInitialState } from "./state";
import { damageWaitingBlocks } from "./waiting-rewards";
import { treasureTierChances } from "./treasure-chances";
import { damageTerrainAutomatically, damageTerrainTile, emptyTerrain, isTerrainTileDepleted, reinforceTerrain, restoreExhaustedTerrain, terrainTileRemainingHealth } from "./terrain";
import type { AutoStrikeTarget, CacheChoice, EventChoice, GameState, RelicFragmentDefinition, RunModifier, TreasureDefinition, TreasureId } from "./types";

type RandomSource = () => number;

export function dealDamage(state: GameState, amount: number, isManual = false, random: RandomSource = Math.random): number {
  if (state.layerIndex >= LAYERS.length || amount <= 0 || !Number.isFinite(amount)) return 0;
  const eventMultiplier = state.activeEvent === "磁暴前兆" && isManual ? 2 : 1;
  let remaining = amount * eventMultiplier, dealt = 0;
  while (remaining > 0 && state.layerIndex < LAYERS.length) {
    if (state.awaitingDescent && remaining > getStats(state).blockMaxHealth * 256) {
      const hit = damageWaitingBlocks(state, remaining, random); remaining -= hit; dealt += hit; continue;
    }
    const wasAwaiting = state.awaitingDescent, hit = Math.min(state.blockHealth, remaining); state.dirt += getProgressMiningIncome(state, hit); state.blockHealth -= hit; remaining -= hit; dealt += hit;
    if (state.blockHealth <= 0) { completeBlock(state, random); if (!wasAwaiting && state.awaitingDescent) remaining = 0; }
  }
  if (isManual) state.combo = Math.min(40, state.combo + 1);
  return dealt;
}

export function manualDrill(state: GameState, random: RandomSource = Math.random, aimMultiplier = 1, tileIndex = state.terrainCursor): number {
  const mirrorTerrain = !state.awaitingDescent;
  if (mirrorTerrain && isTerrainTileDepleted(state, tileIndex)) return 0;
  const stats = getStats(state), critical = random() < stats.critChance, baseIncome = getManualMiningBaseIncome(state, aimMultiplier, stats), eventMultiplier = state.activeEvent === "磁暴前兆" ? 2 : 1;
  // Bound the final strike before passing the pre-event amount to dealDamage.
  const requestedDamage = stats.clickDamage * Math.max(1, aimMultiplier) * (critical ? stats.criticalMultiplier : 1) * eventMultiplier, damage = mirrorTerrain ? Math.min(requestedDamage, terrainTileRemainingHealth(state.terrain[tileIndex], state.runRules)) : requestedDamage, dealt = dealDamage(state, damage / eventMultiplier, true, random);
  if (dealt <= 0) return 0;
  state.dirt += baseIncome; if (mirrorTerrain) damageTerrainTile(state, tileIndex, dealt); state.terrainCursor = tileIndex;
  if (state.layerIndex >= LAYERS.length) emptyTerrain(state); else if (mirrorTerrain) restoreExhaustedTerrain(state);
  return dealt;
}

export function advanceTime(state: GameState, seconds: number, random: RandomSource = Math.random, strikeTargets?: readonly AutoStrikeTarget[], realSeconds = seconds): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  state.combo = Math.max(0, state.combo - realSeconds * .85 * Math.max(.35, 1 - state.skills.comboGuard * .12)); state.eventSeconds = Math.max(0, state.eventSeconds - seconds);
  state.boosts.damage = Math.max(0, state.boosts.damage - seconds); state.boosts.yield = Math.max(0, state.boosts.yield - seconds); state.boosts.find = Math.max(0, state.boosts.find - seconds);
  if (state.eventSeconds === 0) state.activeEvent = null;
  const automaticStats = getStats(state), automaticDamage = automaticStats.autoDamage * seconds;
  const workingIncome = getAutomaticMiningBaseIncome(state, automaticStats) * seconds;
  let didDamageTerrain = false;
  if (strikeTargets === undefined) {
    const mirrorTerrain = !state.awaitingDescent, dealt = dealDamage(state, automaticDamage, false, random); if (automaticDamage > 0) state.dirt += workingIncome * Math.min(1, dealt / automaticDamage); if (mirrorTerrain) didDamageTerrain = damageTerrainAutomatically(state, dealt) > 0;
  } else {
    const startedAwaiting = state.awaitingDescent;
    for (const target of strikeTargets) {
      if (!Number.isFinite(target.weight) || target.weight <= 0 || state.layerIndex >= LAYERS.length) continue;
      const mirrorTerrain = !state.awaitingDescent;
      if (mirrorTerrain && isTerrainTileDepleted(state, target.tileIndex)) continue;
      const requested = automaticDamage * target.weight, damage = mirrorTerrain ? Math.min(requested, terrainTileRemainingHealth(state.terrain[target.tileIndex], state.runRules)) : requested;
      const dealt = dealDamage(state, damage, false, random); if (requested > 0) state.dirt += workingIncome * target.weight * Math.min(1, dealt / requested); if (mirrorTerrain && dealt > 0) { damageTerrainTile(state, target.tileIndex, dealt); state.terrainCursor = target.tileIndex; didDamageTerrain = true; }
      if (!startedAwaiting && state.awaitingDescent) break;
    }
  }
  if (state.layerIndex >= LAYERS.length) emptyTerrain(state); else if (didDamageTerrain) restoreExhaustedTerrain(state);
}

function completeBlock(state: GameState, random: RandomSource): void {
  const layer = LAYERS[state.layerIndex], stats = getStats(state);
  state.dirt += getBlockDirtReward(state, stats) * (1 - MINING_PROGRESS_SHARE); state.runStats.blocksBroken += 1;
  maybeFindTreasure(state, random); maybeDiscoverRelic(state, random);
  if (random() < stats.cacheChance) state.sealedCaches += 1;
  if (state.awaitingDescent) { state.blockHealth = Math.ceil(blockHealth(layer, layer.blocks - 1, state.runRules) * 1.25); return; }
  state.blockIndex += 1; state.combo = Math.max(0, state.combo - 2);
  if (state.blockIndex < layer.blocks) { state.blockHealth = blockHealth(layer, state.blockIndex, state.runRules); return; }
  if (state.layerIndex === LAYERS.length - 1) { guaranteeLayerTreasure(state); guaranteeLayerRelic(state); state.sealedCaches += 2; state.layerIndex = LAYERS.length; state.blockIndex = 0; state.blockHealth = 0; state.awaitingDescent = false; state.runStats.layersCleared += 1; return; }
  state.blockIndex = layer.blocks - 1; state.awaitingDescent = true; state.blockHealth = Math.ceil(blockHealth(layer, state.blockIndex, state.runRules) * 1.25); state.runStats.layersCleared += 1; state.sealedCaches += 1; guaranteeLayerTreasure(state); guaranteeLayerRelic(state);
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
  storeTreasure(state, chooseTreasure(state, random));
}

function chooseTreasure(state: GameState, random: RandomSource, rareBias = 0): TreasureDefinition {
  const pool = TREASURES.filter((entry) => entry.minLayer === Math.min(state.layerIndex, LAYERS.length - 1));
  const weights = treasureTierChances(state, rareBias);
  const roll = random(); let cumulative = 0, index = 0;
  for (let candidate = 0; candidate < weights.length; candidate += 1) { cumulative += weights[candidate]; if (roll < cumulative) { index = candidate; break; } }
  const tierPool = pool.filter((entry) => entry.tier === index + 1);
  return tierPool[Math.min(tierPool.length - 1, Math.floor(random() * tierPool.length))];
}

export function storeTreasure(state: GameState, entry: TreasureDefinition): boolean {
  if (state.inventory[entry.id] === 0 && getStats(state).inventorySlotsUsed >= getInventoryCapacity(state)) return false;
  state.inventory[entry.id] += 1; if (!state.discoveries.includes(entry.id)) state.discoveries.push(entry.id);
  return true;
}

function guaranteeLayerTreasure(state: GameState): void {
  const pool = TREASURES.filter((entry) => entry.minLayer === state.layerIndex); storeTreasure(state, pool.find((entry) => entry.tier === 2)!); storeTreasure(state, pool.find((entry) => entry.tier === 3)!);
}

export function openCache(state: GameState, choice: CacheChoice, random: RandomSource = Math.random): string | null {
  if (state.sealedCaches <= 0) return null;
  if (choice === "power" && state.layerIndex >= LAYERS.length) return "本轮已完成，超载不再生效；宝箱已保留，可选择物资或勘探奖励";
  if (choice === "power" && state.boosts.damage >= 60) return `已有超载伤害 ×${boostEffectValue(state, "damage").toLocaleString("zh-CN", { maximumFractionDigits: 2 })}，剩余 ${Math.ceil(state.boosts.damage)} 游戏秒；本次不会延长，宝箱已保留`;
  if (choice === "survey") { const treasure = chooseTreasure(state, random, .22); if (!storeTreasure(state, treasure)) return `背包新格不足，L${treasure.tier} ${treasure.name} 未收入，宝箱没有消耗`; state.sealedCaches -= 1; state.runStats.cachesOpened += 1; if (state.layerIndex >= LAYERS.length) return `勘探协议：获得 L${treasure.tier} ${treasure.name}`; state.boosts.find = Math.max(state.boosts.find, 75); return `勘探协议：获得 L${treasure.tier} ${treasure.name}；宝物发现率 ${(getStats(state).findChance * 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}%，强化剩余 ${Math.ceil(state.boosts.find)} 游戏秒`; }
  state.sealedCaches -= 1; state.runStats.cachesOpened += 1;
  if (choice === "power") { state.boosts.damage = Math.max(state.boosts.damage, 60); return `超载协议：伤害 ×${boostEffectValue(state, "damage").toLocaleString("zh-CN", { maximumFractionDigits: 2 })}，强化剩余 ${Math.ceil(state.boosts.damage)} 游戏秒`; }
  if (choice === "wealth") { const reward = getCacheWealthReward(state); state.dirt += reward; if (state.layerIndex >= LAYERS.length) return `物资协议：获得 ${reward.toLocaleString("zh-CN")} 泥土`; state.boosts.yield = Math.max(state.boosts.yield, 45); return `物资协议：获得 ${reward.toLocaleString("zh-CN")} 泥土；挖掘产土 ×${boostEffectValue(state, "yield").toLocaleString("zh-CN", { maximumFractionDigits: 2 })}，强化剩余 ${Math.ceil(state.boosts.yield)} 游戏秒`; }
  return null;
}

export function calibrateCache(state: GameState, score: number, random: RandomSource = Math.random): string | null {
  if (state.sealedCaches <= 0) return null;
  const accuracy = Math.max(0, Math.min(1, score));
  if (accuracy >= .85) {
    const treasures = [chooseTreasure(state, random, .38), chooseTreasure(state, random, .3)], stored = treasures.filter((treasure) => storeTreasure(state, treasure)), missed = treasures.length - stored.length;
    if (state.layerIndex >= LAYERS.length && stored.length === 0) return "完美校准：背包已满，宝物未收入；宝箱已保留，请先腾出新格";
    if (stored.length === 0 && state.boosts.damage >= 90 && !canExtendFindBoost(state, 90)) return `完美校准：背包已满，${missed} 件宝物未收入；本次强化没有新增效果，宝箱已保留`;
    state.sealedCaches -= 1; state.runStats.cachesOpened += 1;
    if (state.layerIndex >= LAYERS.length) return `完美校准：${[stored.length ? `获得 ${stored.map((treasure) => `L${treasure.tier} ${treasure.name}`).join("、")}` : "", missed ? `背包已满，${missed} 件宝物未收入` : ""].filter(Boolean).join("；")}`;
    state.boosts.damage = Math.max(state.boosts.damage, 90); state.boosts.find = Math.max(state.boosts.find, 90);
    return `完美校准：${stored.length ? `获得 ${stored.map((treasure) => `L${treasure.tier} ${treasure.name}`).join("、")}；` : ""}${missed ? `背包已满，${missed} 件宝物未收入；` : ""}伤害 ×${boostEffectValue(state, "damage").toLocaleString("zh-CN", { maximumFractionDigits: 2 })}，剩余 ${Math.ceil(state.boosts.damage)} 游戏秒；宝物发现率 ${(getStats(state).findChance * 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}%，剩余 ${Math.ceil(state.boosts.find)} 游戏秒`;
  }
  if (accuracy >= .55) {
    const treasure = chooseTreasure(state, random, .2), stored = storeTreasure(state, treasure);
    if (state.layerIndex >= LAYERS.length && !stored) return "校准成功：背包已满，宝物未收入；宝箱已保留，请先腾出新格";
    if (!stored && !canExtendFindBoost(state, 60)) return "校准成功：背包已满，宝物未收入；本次强化没有新增效果，宝箱已保留";
    state.sealedCaches -= 1; state.runStats.cachesOpened += 1;
    const reward = stored ? `获得 L${treasure.tier} ${treasure.name}` : "背包已满，宝物未收入"; if (state.layerIndex >= LAYERS.length) return `校准成功：${reward}`; state.boosts.find = Math.max(state.boosts.find, 60); return `校准成功：${reward}；宝物发现率 ${(getStats(state).findChance * 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}%，强化剩余 ${Math.ceil(state.boosts.find)} 游戏秒`;
  }
  state.sealedCaches -= 1; state.runStats.cachesOpened += 1;
  const fallback = Math.round(getLayerDirt(state) * 8); state.dirt += fallback; return `校准偏移：回收 ${fallback.toLocaleString("zh-CN")} 泥土`;
}

export function resolveEvent(state: GameState, choice: EventChoice, random: RandomSource = Math.random): string | null {
  if (!state.activeEvent || state.eventSeconds <= 0) return null;
  const eventName = state.activeEvent;
  if (choice === "secure") {
    const item = TREASURES.find((entry) => entry.minLayer === Math.min(state.layerIndex, LAYERS.length - 1) && entry.rarity === "普通")!;
    if (!storeTreasure(state, item)) return `背包新格不足，L${item.tier} ${item.name} 未收入；事件保留并继续计时，请先腾出新格`;
    state.activeEvent = null; state.eventSeconds = 0; return `已封存 ${eventName}：获得 L${item.tier} ${item.name}`;
  }
  state.activeEvent = null; state.eventSeconds = 0;
  if (random() < EVENT_PUSH_SUCCESS_CHANCE) {
    const item = chooseTreasure(state, random, .3), stored = storeTreasure(state, item); state.sealedCaches += 1;
    if (state.layerIndex >= LAYERS.length) return stored ? `超限成功：获得 L${item.tier} ${item.name}、1 个异常容器` : "超限成功：获得 1 个异常容器；背包已满，未能收入宝物";
    state.boosts.damage = Math.max(state.boosts.damage, 30); return stored ? `超限成功：获得 L${item.tier} ${item.name}、异常容器和 30 秒超载` : "超限成功：获得异常容器和 30 秒超载；背包已满，未能收入宝物";
  }
  if (state.layerIndex >= LAYERS.length) return `超限失败：${eventName} 已结束，本轮已完成，无额外奖励`;
  const healthBefore = state.blockHealth; state.blockHealth = Math.ceil(healthBefore * 1.2); if (!state.awaitingDescent) reinforceTerrain(state, state.blockHealth - healthBefore); return `超限失败：${eventName} 扰动岩层，当前岩块耐久提高 20%`;
}

export function decodeEvent(state: GameState, success: boolean, random: RandomSource = Math.random): string | null {
  if (!state.activeEvent || state.eventSeconds <= 0) return null;
  const eventName = state.activeEvent; state.activeEvent = null; state.eventSeconds = 0;
  if (success) {
    const treasure = chooseTreasure(state, random, .36), stored = storeTreasure(state, treasure); state.sealedCaches += 2;
    if (state.layerIndex >= LAYERS.length) return stored ? `频谱解码成功：获得 L${treasure.tier} ${treasure.name}、2 个异常容器` : "频谱解码成功：获得 2 个异常容器；背包已满，未能收入宝物";
    state.boosts.yield = Math.max(state.boosts.yield, 75); return stored ? `频谱解码成功：获得 L${treasure.tier} ${treasure.name}、2 个异常容器和 75 秒产量强化` : "频谱解码成功：获得 2 个异常容器和 75 秒产量强化；背包已满，未能收入宝物";
  }
  if (state.layerIndex >= LAYERS.length) return `频谱错位：${eventName} 已结束，本轮已完成，无额外奖励`;
  const healthBefore = state.blockHealth; state.blockHealth = Math.ceil(healthBefore * 1.1); if (!state.awaitingDescent) reinforceTerrain(state, state.blockHealth - healthBefore); return `频谱错位：${eventName} 消散，当前岩块耐久提高 10%`;
}

export function descend(state: GameState): boolean {
  if (!state.awaitingDescent || state.layerIndex >= LAYERS.length - 1) return false;
  state.layerIndex += 1; state.blockIndex = 0; state.awaitingDescent = false; state.blockHealth = blockHealth(LAYERS[state.layerIndex], 0, state.runRules);
  state.activeEvent = EVENTS[(state.layerIndex - 1) % EVENTS.length]; state.eventSeconds = (18 + state.tools.capacitor * 3) * (1 + getCollectionBonuses(state).event) * (state.runModifier === "volatile" ? 1.65 : 1); return true;
}

export function sellAll(state: GameState): number {
  const stats = getStats(state), value = stats.inventoryValue; if (value <= 0) return 0;
  state.dirt += value; state.runStats.itemsSold += stats.inventoryCount;
  for (const entry of TREASURES) state.inventory[entry.id] = 0;
  return value;
}

export function sellTreasure(state: GameState, id: TreasureId, amount = 1): number {
  const entry = TREASURES.find((item) => item.id === id), sold = Math.min(state.inventory[id], Math.max(0, Math.floor(amount))); if (!entry || sold <= 0) return 0;
  const value = Math.max(1, Math.floor(entry.value * getStats(state).saleMultiplier)) * sold; state.inventory[id] -= sold; state.dirt += value; state.runStats.itemsSold += sold; return value;
}

export function estimateOffline(state: GameState, seconds: number, random: RandomSource = Math.random): { seconds: number; dirt: number; treasures: number } {
  const capped = Math.max(0, Math.min(8 * 60 * 60, seconds)), stats = getStats(state);
  if (capped === 0 || stats.atCore) return { seconds: capped, dirt: 0, treasures: 0 };
  const beforeDirt = state.dirt, beforeItems = stats.inventoryCount; let remaining = capped;
  while (remaining > 0 && state.layerIndex < LAYERS.length) {
    const current = getStats(state), timers = [state.eventSeconds, ...Object.values(state.boosts)].filter((time) => time > 0);
    const horizon = Math.min(remaining, ...timers); let elapsed = horizon;
    if (current.autoDamage > 0) {
      if (state.awaitingDescent) {
        const requested = current.autoDamage * horizon, dealt = damageWaitingBlocks(state, requested, random);
        elapsed = dealt === requested ? horizon : dealt / current.autoDamage;
        state.dirt += getAutomaticMiningBaseIncome(state, current) * elapsed;
      }
      else {
        elapsed = Math.min(horizon, state.blockHealth / current.autoDamage);
        const damage = elapsed === state.blockHealth / current.autoDamage ? state.blockHealth : current.autoDamage * elapsed;
        const income = getAutomaticMiningBaseIncome(state, current) * elapsed;
        const dealt = dealDamage(state, damage, false, random); state.dirt += income;
        damageTerrainAutomatically(state, dealt);
        if (state.layerIndex >= LAYERS.length) emptyTerrain(state); else restoreExhaustedTerrain(state);
      }
    }
    state.combo = Math.max(0, state.combo - elapsed * .85 * Math.max(.35, 1 - state.skills.comboGuard * .12));
    state.eventSeconds = Math.max(0, state.eventSeconds - elapsed); if (state.eventSeconds === 0) state.activeEvent = null;
    for (const kind of ["damage", "yield", "find"] as const) state.boosts[kind] = Math.max(0, state.boosts[kind] - elapsed);
    remaining = Math.max(0, remaining - elapsed);
  }
  return { seconds: capped, dirt: state.dirt - beforeDirt, treasures: getStats(state).inventoryCount - beforeItems };
}

export function prestige(state: GameState, now = Date.now()): { state: GameState; earned: number } | null {
  if (state.layerIndex < LAYERS.length) return null;
  const earned = Math.max(3, 3 + Math.floor(state.discoveries.length / 6) + Math.floor(state.coresReached / 2));
  const next = createInitialState(now), modifiers: RunModifier[] = ["abundant", "fractured", "volatile"]; next.coreData = state.coreData + earned; next.research = { ...state.research }; next.discoveries = [...state.discoveries] as TreasureId[]; next.equipped = [...state.equipped]; next.badges = [...state.badges]; next.relicFragments = [...state.relicFragments]; next.coresReached = state.coresReached + 1; next.runModifier = modifiers[state.coresReached % modifiers.length];
  return { state: next, earned };
}
