import { EARTH_DEPTH_KM, LAYERS, RESEARCH, TREASURES } from "./content";
import type { GameState, GameStats, Layer, ResearchId } from "./types";

export const costAtLevel = (base: number, scale: number, level: number) => Math.ceil(base * Math.pow(scale, Math.max(0, level)));
export const blockHealth = (layer: Layer, blockIndex: number) => Math.ceil(layer.baseHp * (layer.startKm === 0 ? 1 : 1.08) * Math.pow(1.115, blockIndex) * (blockIndex === layer.blocks - 1 ? 1.65 : 1));
export const comboFeedbackTier = (combo: number): 0 | 1 | 2 | 3 => !Number.isFinite(combo) || combo < 5 ? 0 : combo < 12 ? 1 : combo < 20 ? 2 : 3;

export function researchCost(id: ResearchId, level: number): number {
  const entry = RESEARCH.find((item) => item.id === id);
  return entry ? costAtLevel(entry.baseCost, entry.scale, level) : Number.POSITIVE_INFINITY;
}

export function getDepthKm(state: GameState): number {
  if (state.layerIndex >= LAYERS.length) return EARTH_DEPTH_KM;
  const layer = LAYERS[state.layerIndex]; if (state.awaitingDescent) return layer.endKm;
  const maxHp = blockHealth(layer, state.blockIndex), withinBlock = 1 - state.blockHealth / maxHp, local = (state.blockIndex + Math.max(0, withinBlock)) / layer.blocks;
  return Math.round(layer.startKm + (layer.endKm - layer.startKm) * local);
}

export function getCollectionBonuses(state: GameState): Record<"click" | "auto" | "dirt" | "find" | "sale" | "crit" | "cache" | "event", number> {
  const result = { click: 0, auto: 0, dirt: 0, find: 0, sale: 0, crit: 0, cache: 0, event: 0 };
  for (const id of state.discoveries) { const item = TREASURES.find((entry) => entry.id === id); if (item) result[item.effect] += item.effectValue; }
  for (const id of state.equipped) { const item = TREASURES.find((entry) => entry.id === id); if (item) result[item.effect] += item.effectValue; }
  return result;
}

export function getStats(state: GameState): GameStats {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  const collection = getCollectionBonuses(state);
  const relicCount = state.relicFragments.length, relicStrength = 1 + state.skills.relicLore * .12, relicClick = 1 + relicCount * .015 * relicStrength, relicAuto = 1 + relicCount * .02 * relicStrength, relicDirt = 1 + relicCount * .012 * relicStrength;
  const eventDamage = state.activeEvent === "地下空洞" ? 1.5 : state.activeEvent === "重力潮汐" ? .7 : 1;
  const modifierDamage = state.runModifier === "fractured" ? 1.22 : state.runModifier === "abundant" ? .92 : 1;
  const toolEfficiency = 1 + state.workers.engineer * .08;
  const overdrive = state.combo >= 18 ? 1 + state.skills.overdrive * .35 : 1;
  const comboMultiplier = 1 + Math.min(25, state.combo) * (.018 + state.tools.resonator * .005 * toolEfficiency + state.skills.combo * .004);
  const boostDamage = state.boosts.damage > 0 ? 2 : 1;
  const spellPower = (1 + state.skills.quake * .2) * (state.skills.earthSong ? 2 : 1) * (state.skills.coreMastery ? 5 : 1);
  const clickDamage = (3 + state.tools.striker * 3 * toolEfficiency) * (1 + state.skills.force * .15 + state.skills.tempo * .1 + collection.click) * (1 + state.research.drive * .18) * relicClick * comboMultiplier * overdrive * spellPower * eventDamage * boostDamage * modifierDamage;
  const workerKinds = Object.values(state.workers).filter((level) => level > 0).length;
  const coordination = 1 + workerKinds * state.skills.coordination * .035;
  const toolKinds = Object.values(state.tools).filter((level) => level > 0).length + 1;
  const workerPower = state.workers.crawler * 3.6 + state.workers.badger * 5.2 * (1 + state.skills.badgerBond * .3);
  const toolNetwork = 1 + toolKinds * state.skills.toolNetwork * .025;
  const autoDamage = workerPower * (1 + state.workers.engineer * .12) * (1 + state.skills.crew * .22 + state.skills.maintenance * .35 + collection.auto) * (1 + state.research.automation * .2) * relicAuto * coordination * toolNetwork * spellPower * eventDamage * boostDamage * modifierDamage;
  const eventYield = state.activeEvent === "热脉喷涌" ? 1.6 : 1;
  const boostYield = state.boosts.yield > 0 ? 1.75 : 1;
  const modifierYield = state.runModifier === "abundant" ? 1.2 : 1;
  const dirtMultiplier = (1 + state.workers.hauler * .14 + state.skills.logistics * .12 + state.tools.extractor * .1 * toolEfficiency + collection.dirt) * (1 + state.research.geology * .12) * relicDirt * (state.skills.earthSong ? 2 : 1) * (state.skills.coreMastery ? 5 : 1) * eventYield * boostYield * modifierYield;
  const boostFind = state.boosts.find > 0 ? .18 : 0;
  const eventFind = state.activeEvent === "重力潮汐" ? .14 : 0;
  const modifierFind = state.runModifier === "abundant" ? .08 : 0;
  const findChance = Math.min(.8, .08 + state.tools.scanner * .022 * toolEfficiency + state.workers.surveyor * .014 + state.skills.fortune * .028 + state.skills.prospectorSpell * .04 + state.research.geology * .01 + boostFind + eventFind + collection.find + modifierFind);
  const cacheChance = Math.min(.48, .018 + state.workers.archivist * .012 + state.skills.archaeology * .014 + state.skills.cacheHunting * .02 + state.skills.prospectorSpell * .025 + collection.cache + (state.runModifier === "volatile" ? .05 : 0));
  const critChance = Math.min(.65, .03 + state.tools.breaker * .035 * toolEfficiency + state.skills.critical * .04 + collection.crit);
  const criticalMultiplier = 3 + state.skills.faultBurst * .35;
  const saleMultiplier = (1 + state.workers.surveyor * .08 + state.skills.appraisal * .2 + state.skills.market * .35 + collection.sale) * (1 + state.research.geology * .12) * (state.skills.earthSong ? 2 : 1) * (state.skills.coreMastery ? 5 : 1) * (state.runModifier === "fractured" ? .88 : 1);
  let inventoryCount = 0, inventoryValue = 0;
  for (const entry of TREASURES) { inventoryCount += state.inventory[entry.id]; inventoryValue += state.inventory[entry.id] * entry.value; }
  const normalMax = state.layerIndex >= LAYERS.length ? 0 : blockHealth(layer, state.blockIndex), expectedMax = state.awaitingDescent ? Math.ceil(normalMax * 1.25) : normalMax;
  return { depthKm: getDepthKm(state), blockMaxHealth: Math.max(expectedMax, state.blockHealth), clickDamage, autoDamage, dirtMultiplier, findChance, cacheChance, critChance, criticalMultiplier, saleMultiplier, inventoryCount, inventoryValue: Math.floor(inventoryValue * saleMultiplier), atCore: state.layerIndex >= LAYERS.length };
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0"; if (value < 1000) return Math.floor(value).toLocaleString("zh-CN");
  const units = ["K", "M", "B", "T", "Qa", "Qi"]; let result = value, unit = -1;
  while (result >= 1000 && unit < units.length - 1) { result /= 1000; unit += 1; }
  return `${result.toFixed(result >= 100 ? 0 : 1)}${units[unit]}`;
}
