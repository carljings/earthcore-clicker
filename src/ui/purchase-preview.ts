import { RELIC_FRAGMENTS } from "../game/content";
import { getCollectionBonuses, getStats } from "../game/math";
import type { GameState, GameStats, PurchaseId, SkillId, ToolId, WorkerId } from "../game/types";
import { layoutYardTools } from "../render/tool-yard";

export function previewPurchase(state: GameState, id: PurchaseId): GameStats {
  const next = { ...state, tools: { ...state.tools }, workers: { ...state.workers }, skills: { ...state.skills } };
  if (id in next.tools) next.tools[id as ToolId] += 1;
  else if (id in next.workers) next.workers[id as WorkerId] += 1;
  else next.skills[id as SkillId] += 1;
  return getStats(next);
}

const number = (value: number) => value > 0 && value < .1 ? "<0.1" : value.toLocaleString("zh-CN", { maximumFractionDigits: 1 });
const relative = (next: number, current: number) => current > 0 ? (next / current - 1) * 100 : 0;

export function archivistExtraBenefits(state: GameState, beforeCount: number, afterCount: number): string[] {
  const parts: string[] = [];
  // Regular excavation drops use this bias; cache protocols add their own rare bias.
  const rareBias = (count: number) => Math.min(.34, state.skills.archaeology * .018 + state.skills.rareMap * .025 + count * .012);
  const highTierGain = (rareBias(afterCount) - rareBias(beforeCount)) * 100;
  if (highTierGain > .00001) parts.push(`挖掘宝物高阶占比 +${number(highTierGain)}百分点`);
  const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex >= state.layerIndex && !state.relicFragments.includes(entry.id));
  const relicChance = (count: number) => Math.min(1, .018 + count * .006 + state.skills.archaeology * .008);
  const relicGain = (relicChance(afterCount) - relicChance(beforeCount)) * 100;
  if (relic && relicGain > .00001) parts.push(`${relic.layerIndex === state.layerIndex ? "本层" : "后续地层"}遗迹发现 +${number(relicGain)}百分点`);
  return parts;
}

export function purchaseBenefit(state: GameState, id: PurchaseId, before = getStats(state)): string {
  const after = previewPurchase(state, id), parts: string[] = [];
  const change = (label: string, key: "dirtMultiplier" | "saleMultiplier") => {
    const gain = relative(after[key], before[key]);
    if (gain > .00001) parts.push(`${label} +${number(gain)}%`);
  };
  const chance = (label: string, key: "findChance" | "cacheChance" | "critChance") => {
    const gain = (after[key] - before[key]) * 100;
    if (gain > .00001) parts.push(`${label} +${number(gain)}百分点`);
  };
  if (id === "hauler" || id === "extractor") change("产土", "dirtMultiplier");
  if (id === "surveyor" || id === "scanner") { chance("寻宝", "findChance"); change("售价", "saleMultiplier"); }
  if (id === "archivist") { chance("宝箱", "cacheChance"); parts.push(...archivistExtraBenefits(state, state.workers.archivist, state.workers.archivist + 1)); }
  if (id === "breaker") chance("暴击", "critChance");
  if (id === "capacitor") parts.push(`下次地层事件 +${number(3 * (1 + getCollectionBonuses(state).event) * (state.runModifier === "volatile" ? 1.65 : 1))}秒`);
  if (id === "resonator") parts.push(`每次连击加成 +${number(.5 * (1 + state.workers.engineer * .08))}百分点`);
  if (after.autoDamage > before.autoDamage + .00001) parts.push(`自动 +${number(after.autoDamage - before.autoDamage)}力/秒`);
  if (after.clickDamage > before.clickDamage + .00001) parts.push(`点击 +${number(after.clickDamage - before.clickDamage)}力`);
  if (after.inventoryCapacity > before.inventoryCapacity) parts.push(`背包 +${after.inventoryCapacity - before.inventoryCapacity}格`);
  if (id === "rootkeeper" && before.autoDamage === 0) parts.push(`根脉系数 +${number(8 * (1 + state.skills.rootChorus * .15))}百分点 · 待挖土工加入`);
  if (id === "engineer") {
    change("产土", "dirtMultiplier"); chance("寻宝", "findChance"); chance("暴击", "critChance");
    if (!parts.length) parts.push("待添置工具或挖土工后生效");
  }
  if (!parts.length && id in state.tools) {
    const tools = { ...state.tools, [id]: state.tools[id as ToolId] + 1 };
    if (layoutYardTools(tools).length > layoutYardTools(state.tools).length) parts.push("场上工具 +1 件");
  }
  return parts.slice(0, 2).join(" · ") || "当前相关效果已达上限";
}

// Excludes currency and boost countdowns, includes every input that changes production.
export function productionSignature(state: GameState): string {
  return JSON.stringify([state.runRules, state.layerIndex, state.tools, state.workers, state.skills, state.research, state.discoveries, state.equipped, state.relicFragments, state.combo, Object.values(state.boosts).map((seconds) => seconds > 0), state.activeEvent, state.runModifier]);
}
