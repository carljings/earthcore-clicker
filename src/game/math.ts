import { CORE_REWARD_MULTIPLIER, DEEP_EXPEDITION, EARTH_DEPTH_KM, LAYERS, RESEARCH, TREASURES } from "./content";
import type { GameState, GameStats, Layer, ResearchId, RunRules, WorkerId } from "./types";

export type AutoWorkerKind = "crawler" | "sporeling" | "golem" | "badger";

export function boostEffectValue(state: Pick<GameState, "skills">, kind: "damage" | "yield" | "find"): number {
  return ({ damage: 2, yield: 1.75, find: .18 })[kind] + state.skills.commandAmplifier * ({ damage: .15, yield: .1, find: .03 })[kind];
}

export function canExtendFindBoost(state: GameState, seconds: number): boolean {
  if (state.layerIndex >= LAYERS.length || seconds <= state.boosts.find) return false;
  const baseline = { ...state, boosts: { ...state.boosts, find: 0 } }, boosted = { ...baseline, boosts: { ...baseline.boosts, find: 1 } };
  if (getStats(boosted).findChance > getStats(baseline).findChance) return true;
  // A capped tide must end before the added time expires to leave any useful window.
  return state.activeEvent === "重力潮汐" && state.eventSeconds < seconds && getStats({ ...boosted, activeEvent: null }).findChance > getStats({ ...baseline, activeEvent: null }).findChance;
}

export function getWorkerBasePower(state: Pick<GameState, "runRules">, id: WorkerId): number {
  const base = { crawler: 3.6, sporeling: 2.4, golem: 12, badger: 5.2 }[id as AutoWorkerKind] ?? 0;
  return base * (state.runRules === 2 ? DEEP_EXPEDITION.workerPower : 1);
}

export function getLayerDirt(state: Pick<GameState, "runRules" | "layerIndex">): number {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  return layer.dirt * (state.runRules === 2 && state.layerIndex > 0 ? DEEP_EXPEDITION.layerYield : 1) * (state.layerIndex >= LAYERS.length - 1 ? CORE_REWARD_MULTIPLIER : 1);
}

export function getAutoWorkerContributions(state: GameState): Record<AutoWorkerKind, number> {
  return {
    crawler: state.workers.crawler * getWorkerBasePower(state, "crawler"),
    sporeling: state.workers.sporeling * getWorkerBasePower(state, "sporeling") * (1 + state.skills.sporeTraining * .3),
    golem: state.workers.golem * getWorkerBasePower(state, "golem") * (1 + state.skills.golemAssembly * .3),
    badger: state.workers.badger * getWorkerBasePower(state, "badger") * (1 + state.skills.badgerBond * .3)
  };
}

export const costAtLevel = (base: number, scale: number, level: number) => Math.ceil(base * Math.pow(scale, Math.max(0, level)));
export const blockHealth = (layer: Layer, blockIndex: number, runRules: RunRules = 2) => Math.ceil(layer.baseHp * (runRules === 2 ? DEEP_EXPEDITION.layerHealth[LAYERS.indexOf(layer)] ?? 1 : 1) * (layer.startKm === 0 ? 1 : 1.08) * Math.pow(1.115, blockIndex) * (blockIndex === layer.blocks - 1 ? 1.65 : 1));
export const comboFeedbackTier = (combo: number): 0 | 1 | 2 | 3 => !Number.isFinite(combo) || combo < 5 ? 0 : combo < 12 ? 1 : combo < 20 ? 2 : 3;

export function getComboMultiplier(state: Pick<GameState, "combo" | "tools" | "workers" | "skills">): number {
  const toolEfficiency = 1 + state.workers.engineer * .08;
  return 1 + Math.min(25, state.combo) * (.018 + state.tools.resonator * .005 * toolEfficiency + state.skills.combo * .004 + state.skills.shovelArc * .003);
}

export function researchCost(id: ResearchId, level: number): number {
  const entry = RESEARCH.find((item) => item.id === id);
  return entry ? costAtLevel(entry.baseCost, entry.scale, level) : Number.POSITIVE_INFINITY;
}

export function getDepthKm(state: GameState): number {
  if (state.layerIndex >= LAYERS.length) return EARTH_DEPTH_KM;
  const layer = LAYERS[state.layerIndex]; if (state.awaitingDescent) return layer.endKm;
  const maxHp = blockHealth(layer, state.blockIndex, state.runRules), withinBlock = 1 - state.blockHealth / maxHp, local = (state.blockIndex + Math.max(0, withinBlock)) / layer.blocks;
  return Math.round(layer.startKm + (layer.endKm - layer.startKm) * local);
}

export function getCollectionBonuses(state: GameState): Record<"click" | "auto" | "dirt" | "find" | "sale" | "crit" | "cache" | "event", number> {
  const result = { click: 0, auto: 0, dirt: 0, find: 0, sale: 0, crit: 0, cache: 0, event: 0 };
  for (const id of state.discoveries) { const item = TREASURES.find((entry) => entry.id === id); if (item) result[item.effect] += item.effectValue; }
  for (const id of state.equipped) { const item = TREASURES.find((entry) => entry.id === id); if (item) result[item.effect] += item.effectValue; }
  return result;
}

export function getInventoryCapacity(state: GameState): number {
  return 10 + state.skills.appraisal * 3 + state.skills.deepVault * 5;
}

export function getStats(state: GameState): GameStats {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  const collection = getCollectionBonuses(state);
  const relicCount = state.relicFragments.length, relicStrength = 1 + state.skills.relicLore * .12, relicClick = 1 + relicCount * .015 * relicStrength, relicAuto = 1 + relicCount * .02 * relicStrength, relicDirt = 1 + relicCount * .012 * relicStrength;
  const eventDamage = state.activeEvent === "地下空洞" ? 1.5 : state.activeEvent === "重力潮汐" ? .7 : 1;
  const modifierDamage = state.runModifier === "fractured" ? 1.22 : state.runModifier === "abundant" ? .92 : 1;
  const toolEfficiency = 1 + state.workers.engineer * .08;
  const overdrive = state.combo >= 18 ? 1 + state.skills.overdrive * .35 : 1;
  const comboMultiplier = getComboMultiplier(state);
  const boostDamage = state.boosts.damage > 0 ? boostEffectValue(state, "damage") : 1;
  const globalMystic = (1 + state.skills.planetPulse * .6) * (state.skills.deepRitual ? 2 : 1) * (state.skills.earthSong ? 2 : 1) * (state.skills.coreMastery ? 5 : 1);
  const spellPower = (1 + state.skills.quake * .2 + state.skills.faultStorm * .35) * globalMystic;
  const manualTraining = (1 + state.skills.force * .15 + state.skills.tempo * .1 + state.skills.spoonBalance * .08 + state.skills.earthbreaker * .3 + collection.click) * (state.skills.manualMastery ? 2 : 1) * (1 + state.research.drive * .18) * relicClick;
  const directClickDamage = (3 + state.tools.striker * 3 * toolEfficiency) * manualTraining * comboMultiplier * overdrive * spellPower * eventDamage * boostDamage * modifierDamage;
  const workerKinds = Object.values(state.workers).filter((level) => level > 0).length;
  const coordination = 1 + workerKinds * state.skills.coordination * .035;
  // The starter spoon always exists. Extra spoons improve clicks, not the number of tool categories.
  const toolKinds = 1 + Object.entries(state.tools).filter(([id, level]) => id !== "striker" && level > 0).length;
  const workerPower = Object.values(getAutoWorkerContributions(state)).reduce((sum, contribution) => sum + contribution, 0);
  const toolNetwork = 1 + toolKinds * state.skills.toolNetwork * .025;
  const rootAura = 1 + state.workers.rootkeeper * .08 * (1 + state.skills.rootChorus * .15);
  const autoDamage = workerPower * (1 + state.workers.engineer * .12) * (1 + state.skills.crew * .22 + state.skills.maintenance * .35 + state.skills.routePlanning * .15 + state.skills.nightShift * .25 + collection.auto) * (state.skills.autonomousSite ? 2 : 1) * (1 + state.research.automation * .2) * relicAuto * coordination * toolNetwork * rootAura * spellPower * eventDamage * boostDamage * modifierDamage;
  const teamStrikeDamage = state.runRules === 2 ? autoDamage * DEEP_EXPEDITION.teamStrike * manualTraining * (1 + (comboMultiplier - 1) * .25) * (1 + (overdrive - 1) * .25) : 0;
  const clickDamage = directClickDamage + teamStrikeDamage;
  const eventYield = state.activeEvent === "热脉喷涌" ? 1.6 : 1;
  const boostYield = state.boosts.yield > 0 ? boostEffectValue(state, "yield") : 1;
  const modifierYield = state.runModifier === "abundant" ? 1.2 : 1;
  const dirtMultiplier = (1 + state.workers.hauler * .14 + state.skills.logistics * .12 + state.skills.magneticHarvest * .25 + state.tools.extractor * .1 * toolEfficiency + collection.dirt) * (1 + state.research.geology * .12) * relicDirt * globalMystic * eventYield * boostYield * modifierYield;
  const boostFind = state.boosts.find > 0 ? boostEffectValue(state, "find") : 0;
  const eventFind = state.activeEvent === "重力潮汐" ? .14 : 0;
  const modifierFind = state.runModifier === "abundant" ? .08 : 0;
  const findBase = .08 + state.tools.scanner * .022 * toolEfficiency + state.workers.surveyor * .014 + state.skills.fortune * .028 + state.skills.prospectorSpell * .04 + state.skills.eventCompass * .04 + state.research.geology * .01 + boostFind + eventFind + collection.find + modifierFind;
  const findChance = Math.min(.92, findBase * (state.skills.deepCatalogue ? 2 : 1));
  const cacheChance = Math.min(.62, .018 + state.workers.archivist * .012 + state.skills.archaeology * .014 + state.skills.cacheHunting * .02 + state.skills.prospectorSpell * .025 + state.skills.deepVault * .03 + collection.cache + (state.runModifier === "volatile" ? .05 : 0));
  const critChance = Math.min(.65, .03 + state.tools.breaker * .035 * toolEfficiency + state.skills.critical * .04 + collection.crit);
  const criticalMultiplier = 3 + state.skills.faultBurst * .35;
  const precisionMultiplier = 1.45 + state.skills.steadyHands * .08;
  const saleMultiplier = (1 + state.workers.surveyor * .08 + state.skills.appraisal * .2 + state.skills.market * .35 + state.skills.bulkSale * .45 + collection.sale) * (state.skills.deepCatalogue ? 2 : 1) * (1 + state.research.geology * .12) * globalMystic * (state.runModifier === "fractured" ? .88 : 1);
  let inventoryCount = 0, inventorySlotsUsed = 0, inventoryValue = 0;
  for (const entry of TREASURES) { const count = state.inventory[entry.id]; inventoryCount += count; inventorySlotsUsed += count > 0 ? 1 : 0; inventoryValue += count * Math.max(1, Math.floor(entry.value * saleMultiplier)); }
  const inventoryCapacity = getInventoryCapacity(state);
  const normalMax = state.layerIndex >= LAYERS.length ? 0 : blockHealth(layer, state.blockIndex, state.runRules), expectedMax = state.awaitingDescent ? Math.ceil(normalMax * 1.25) : normalMax;
  return { depthKm: getDepthKm(state), blockMaxHealth: Math.max(expectedMax, state.blockHealth), clickDamage, teamStrikeDamage, autoDamage, dirtMultiplier, findChance, cacheChance, critChance, criticalMultiplier, precisionMultiplier, saleMultiplier, inventoryCount, inventorySlotsUsed, inventoryCapacity, inventoryValue, atCore: state.layerIndex >= LAYERS.length };
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0"; if (value < 1000) return Math.floor(value).toLocaleString("zh-CN");
  const units = ["K", "M", "B", "T", "Qa", "Qi"]; let result = value, unit = -1;
  while (result >= 1000 && unit < units.length - 1) { result /= 1000; unit += 1; }
  return `${result.toFixed(result >= 100 ? 0 : 1)}${units[unit]}`;
}
