import { DEEP_EXPEDITION, LAYERS } from "./content";
import { blockHealth, getLayerDirt, getStats } from "./math";
import type { GameState, GameStats } from "./types";

export const MINING_PROGRESS_SHARE = .75;

export function getBlockDirtReward(state: GameState, stats = getStats(state)): number {
  return Math.round(getLayerDirt(state) * stats.dirtMultiplier * (state.activeEvent === "化石富集" ? 1.5 : 1));
}

export function getCacheWealthReward(state: GameState): number {
  return Math.round(getLayerDirt(state) * 18 * (1 + state.layerIndex * .15) * (1 + state.skills.cacheYield * .25));
}

function currentBlockMaxHealth(state: GameState): number {
  const layer = LAYERS[state.layerIndex];
  return layer ? Math.ceil(blockHealth(layer, state.blockIndex, state.runRules) * (state.awaitingDescent ? 1.25 : 1)) : 0;
}

export function getProgressMiningIncome(state: GameState, damage: number, stats = getStats(state)): number {
  const health = currentBlockMaxHealth(state);
  return health > 0 && damage > 0 && Number.isFinite(damage) ? getBlockDirtReward(state, stats) * MINING_PROGRESS_SHARE * damage / health : 0;
}

export function getManualMiningBaseIncome(state: GameState, aimMultiplier = 1, stats = getStats(state)): number {
  return Math.max(1, Math.round(stats.dirtMultiplier * Math.max(1, aimMultiplier))) * (1 + state.layerIndex * .1);
}

export function getAutomaticMiningBaseIncome(state: GameState, stats = getStats(state)): number {
  const workers = state.workers.crawler + state.workers.sporeling + state.workers.golem + state.workers.badger;
  return (state.runRules === 2 ? DEEP_EXPEDITION.workerDirtPerSecond : 1) * stats.dirtMultiplier * workers * (1 + state.layerIndex * .1);
}

/** Current-block theoretical work income; excludes critical hits, completion rewards and sales. */
export function getMiningIncomeProjection(state: GameState, stats: GameStats = getStats(state)): { manualPerHit: number; automaticPerSecond: number } {
  if (stats.atCore || (!state.awaitingDescent && state.terrain.every((tile) => tile.stage === 4))) return { manualPerHit: 0, automaticPerSecond: 0 };
  const manualDamage = stats.clickDamage * (state.activeEvent === "磁暴前兆" ? 2 : 1);
  return {
    manualPerHit: getManualMiningBaseIncome(state, 1, stats) + getProgressMiningIncome(state, manualDamage, stats),
    automaticPerSecond: stats.autoDamage > 0 ? getAutomaticMiningBaseIncome(state, stats) + getProgressMiningIncome(state, stats.autoDamage, stats) : 0
  };
}
