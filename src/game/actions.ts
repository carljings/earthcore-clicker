import { DEVICES, RESEARCH, UPGRADES } from "./content";
import { costAtLevel } from "./math";
import { prestige } from "./simulation";
import type { DeviceId, GameState, ResearchId, UpgradeId } from "./types";

export function purchaseUpgrade(state: GameState, id: UpgradeId | DeviceId): boolean {
  const definition = [...UPGRADES, ...DEVICES].find((entry) => entry.id === id);
  if (!definition) return false;
  const level = id in state.upgrades ? state.upgrades[id as UpgradeId] : state.devices[id as DeviceId];
  const cost = costAtLevel(definition.baseCost, definition.scale, level);
  if (definition.currency === "dirt" && state.dirt < cost) return false;
  if (definition.currency === "crystals" && state.crystals < cost) return false;
  if (definition.currency === "dirt") state.dirt -= cost;
  else state.crystals -= cost;
  if (id in state.upgrades) state.upgrades[id as UpgradeId] += 1;
  else state.devices[id as DeviceId] += 1;
  return true;
}

export function purchaseResearch(state: GameState, id: ResearchId): boolean {
  const definition = RESEARCH.find((entry) => entry.id === id);
  if (!definition || state.research[id] > 0 || state.coreData < definition.cost) return false;
  state.coreData -= definition.cost;
  state.research[id] = 1;
  return true;
}

export function performPrestige(state: GameState, now = Date.now()): GameState | null {
  return prestige(state, now);
}
