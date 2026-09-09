import { BADGES, CONTRACTS, FIELD_COMMANDS, LAYERS, RESEARCH, SKILLS, TOOLS, WORKERS } from "./content";
import { completeExpedition, hasWon, isFinaleExtraction } from "./finale";
import { costAtLevel, getStats, researchCost } from "./math";
import { prestige } from "./simulation";
import type { BadgeDefinition, BadgeId, ContractId, FieldCommandId, GameState, PurchaseId, ResearchId, SkillId, ToolId, TreasureId, WorkerId } from "./types";

export function getPurchaseLevel(state: GameState, id: PurchaseId): number {
  if (id in state.tools) return state.tools[id as ToolId];
  if (id in state.workers) return state.workers[id as WorkerId];
  return state.skills[id as SkillId];
}

export function canPurchase(state: GameState, id: PurchaseId): boolean {
  const definition = [...TOOLS, ...WORKERS, ...SKILLS].find((entry) => entry.id === id); if (!definition) return false;
  const level = getPurchaseLevel(state, id); if (definition.maxLevel !== undefined && level >= definition.maxLevel) return false;
  const requirements = definition.requires ? Array.isArray(definition.requires) ? definition.requires : [definition.requires] : [];
  if (requirements.some((requirement) => state.skills[requirement.id] < requirement.level)) return false;
  if (state.coresReached < (definition.minCores ?? 0)) return false;
  return state.dirt >= costAtLevel(definition.baseCost, definition.scale, level);
}

export function purchase(state: GameState, id: PurchaseId): boolean {
  const definition = [...TOOLS, ...WORKERS, ...SKILLS].find((entry) => entry.id === id); if (!definition || !canPurchase(state, id)) return false;
  const level = getPurchaseLevel(state, id); state.dirt -= costAtLevel(definition.baseCost, definition.scale, level);
  if (id in state.tools) state.tools[id as ToolId] += 1; else if (id in state.workers) state.workers[id as WorkerId] += 1; else state.skills[id as SkillId] += 1;
  if (id === "coreMastery") completeExpedition(state);
  state.runStats.purchases += 1; return true;
}

export function purchaseResearch(state: GameState, id: ResearchId): boolean {
  if (!RESEARCH.some((entry) => entry.id === id)) return false;
  const cost = researchCost(id, state.research[id]); if (state.coreData < cost) return false;
  state.coreData -= cost; state.research[id] += 1; return true;
}

export function fieldCommandCost(state: GameState, id: FieldCommandId): number {
  const command = FIELD_COMMANDS.find((entry) => entry.id === id);
  const reserve = Math.max(.35, 1 - state.skills.commandReserve * .08);
  return command ? Math.ceil(command.baseCost * Math.pow(command.scale, Math.max(0, state.layerIndex)) * reserve) : Number.POSITIVE_INFINITY;
}

export function fieldCommandDuration(state: GameState, id: FieldCommandId): number {
  const command = FIELD_COMMANDS.find((entry) => entry.id === id);
  return command ? command.duration * (1 + state.skills.timeDilation * .2 + state.skills.echoCast * .15) : 0;
}

export function surveyCommandTiming(state: GameState): "immediate" | "after-event" | "covered" | "capped" {
  const baseline = { ...state, boosts: { ...state.boosts, find: 0 } }, boosted = { ...baseline, boosts: { ...baseline.boosts, find: 1 } };
  if (getStats(boosted).findChance > getStats(baseline).findChance) return "immediate";
  if (state.activeEvent !== "重力潮汐" || getStats({ ...boosted, activeEvent: null }).findChance <= getStats({ ...baseline, activeEvent: null }).findChance) return "capped";
  return state.eventSeconds < fieldCommandDuration(state, "surveyPulse") ? "after-event" : "covered";
}

export function canActivateFieldCommand(state: GameState, id: FieldCommandId): boolean {
  if (state.layerIndex >= LAYERS.length) return false;
  const command = FIELD_COMMANDS.find((entry) => entry.id === id); if (!command) return false;
  const ready = state.workers[command.requires] > 0 && state.boosts[command.boost] <= 0 && state.dirt >= fieldCommandCost(state, id);
  if (!ready || id !== "surveyPulse") return ready;
  const timing = surveyCommandTiming(state); return timing === "immediate" || timing === "after-event";
}

export function activateFieldCommand(state: GameState, id: FieldCommandId): boolean {
  const command = FIELD_COMMANDS.find((entry) => entry.id === id); if (!command || !canActivateFieldCommand(state, id)) return false;
  const duration = fieldCommandDuration(state, id);
  state.dirt -= fieldCommandCost(state, id); state.boosts[command.boost] = Math.max(state.boosts[command.boost], duration); state.runStats.commandsUsed += 1; return true;
}

export function unlockBadges(state: GameState): BadgeDefinition[] {
  const unlocked: BadgeDefinition[] = [];
  for (const badge of BADGES) {
    if (state.badges.includes(badge.id) || !isBadgeReady(state, badge.id)) continue;
    state.badges.push(badge.id); state.dirt += badge.rewardDirt ?? 0; state.sealedCaches += badge.rewardCaches ?? 0; state.coreData += badge.rewardCoreData ?? 0; unlocked.push(badge);
  }
  return unlocked;
}

function isBadgeReady(state: GameState, id: BadgeId): boolean {
  if (id === "firstDig") return state.runStats.blocksBroken >= 1;
  if (id === "toolRack") return Object.values(state.tools).reduce((sum, level) => sum + level, 1) >= 5;
  if (id === "crewFormed") return Object.values(state.workers).reduce((sum, level) => sum + level, 0) >= 5;
  if (id === "collector") return state.discoveries.length >= 8;
  if (id === "cacheExpert") return state.runStats.cachesOpened >= 3;
  if (id === "commander") return state.runStats.commandsUsed >= 1;
  if (id === "deepDiver") return state.runStats.layersCleared >= 3;
  return isFinaleExtraction(state) || hasWon(state) || state.coresReached > 0;
}

export function isContractReady(state: GameState, id: ContractId): boolean {
  if (state.claimedContracts.includes(id)) return false;
  if (id === "firstSale") return state.runStats.itemsSold >= 5;
  if (id === "crewReady") return Object.values(state.workers).reduce((sum, level) => sum + level, 0) >= 3;
  if (id === "collector") return state.discoveries.length >= 8;
  if (id === "deepDiver") return state.runStats.layersCleared >= 3;
  return state.runStats.cachesOpened >= 3;
}

export function contractProgress(state: GameState, id: ContractId): { current: number; target: number } {
  if (id === "firstSale") return { current: Math.min(5, state.runStats.itemsSold), target: 5 };
  if (id === "crewReady") return { current: Math.min(3, Object.values(state.workers).reduce((sum, level) => sum + level, 0)), target: 3 };
  if (id === "collector") return { current: Math.min(8, state.discoveries.length), target: 8 };
  if (id === "deepDiver") return { current: Math.min(3, state.runStats.layersCleared), target: 3 };
  return { current: Math.min(3, state.runStats.cachesOpened), target: 3 };
}

export function claimContract(state: GameState, id: ContractId): boolean {
  if (!CONTRACTS.some((entry) => entry.id === id) || !isContractReady(state, id)) return false;
  state.claimedContracts.push(id);
  if (id === "firstSale") state.dirt += 350;
  else if (id === "crewReady") state.sealedCaches += 1;
  else if (id === "collector") state.dirt += 1200;
  else if (id === "deepDiver") state.sealedCaches += 2;
  else state.dirt += 4000;
  return true;
}

export function toggleEquippedTreasure(state: GameState, id: TreasureId): boolean {
  if (!state.discoveries.includes(id)) return false;
  const index = state.equipped.indexOf(id);
  if (index >= 0) state.equipped.splice(index, 1);
  else { if (state.equipped.length >= 3) state.equipped.shift(); state.equipped.push(id); }
  return true;
}

export const performPrestige = (state: GameState, now = Date.now()) => prestige(state, now);
