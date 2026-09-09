import { fieldCommandCost } from "../game/actions";
import { FIELD_COMMANDS, RELIC_FRAGMENTS, SKILLS, TREASURE_TIER_CHANCES, WORKERS } from "../game/content";
import { hasWon, isFinaleExtraction } from "../game/finale";
import { getLayerDirt, getStats } from "../game/math";
import type { GameState, GameStats, PurchaseDefinition, SkillId, WorkerId } from "../game/types";

export interface SkillUpgradeDescription {
  lines: string[];
  note: string;
  immediate: boolean;
  nextUnlocks: string[];
  maxed: boolean;
}

type Stat = "clickDamage" | "autoDamage" | "dirtMultiplier" | "findChance" | "cacheChance" | "critChance" | "criticalMultiplier" | "precisionMultiplier" | "saleMultiplier" | "inventoryCapacity";
const EFFECT_STATS: Record<SkillId, readonly Stat[]> = {
  force: ["clickDamage"], tempo: ["clickDamage"], combo: ["clickDamage"], critical: ["critChance"], faultBurst: ["criticalMultiplier"], overdrive: ["clickDamage"],
  spoonBalance: ["clickDamage"], shovelArc: ["clickDamage"], steadyHands: ["precisionMultiplier"], comboGuard: [], earthbreaker: ["clickDamage"], manualMastery: ["clickDamage"],
  crew: ["autoDamage", "clickDamage"], toolNetwork: ["autoDamage", "clickDamage"], logistics: ["dirtMultiplier"], coordination: ["autoDamage", "clickDamage"],
  badgerBond: ["autoDamage", "clickDamage"], maintenance: ["autoDamage", "clickDamage"], sporeTraining: ["autoDamage", "clickDamage"], golemAssembly: ["autoDamage", "clickDamage"],
  rootChorus: ["autoDamage", "clickDamage"], routePlanning: ["autoDamage", "clickDamage"], nightShift: ["autoDamage", "clickDamage"], autonomousSite: ["autoDamage", "clickDamage"],
  fortune: ["findChance"], cacheHunting: ["cacheChance"], appraisal: ["saleMultiplier", "inventoryCapacity"], archaeology: ["cacheChance"],
  relicLore: ["clickDamage", "autoDamage", "dirtMultiplier"], market: ["saleMultiplier"], rareMap: [], cacheYield: [], eventCompass: ["findChance"], bulkSale: ["saleMultiplier"],
  deepVault: ["cacheChance", "inventoryCapacity"], deepCatalogue: ["findChance", "saleMultiplier"], commandReserve: [], quake: ["clickDamage", "autoDamage"],
  prospectorSpell: ["findChance", "cacheChance"], timeDilation: [], commandAmplifier: [], magneticHarvest: ["dirtMultiplier"], echoCast: [], faultStorm: ["clickDamage", "autoDamage"],
  planetPulse: ["clickDamage", "autoDamage", "dirtMultiplier"], deepRitual: ["clickDamage", "autoDamage", "dirtMultiplier"], earthSong: ["clickDamage", "autoDamage", "dirtMultiplier"], coreMastery: ["clickDamage", "autoDamage", "dirtMultiplier"]
};
const LABELS: Record<Stat, string> = {
  clickDamage: "手动破岩", autoDamage: "自动破岩", dirtMultiplier: "产土系数", findChance: "宝物发现率", cacheChance: "容器发现率", critChance: "暴击率",
  criticalMultiplier: "暴击倍率", precisionMultiplier: "精准倍率", saleMultiplier: "出售系数", inventoryCapacity: "背包容量"
};
const CAPS = { findChance: .92, cacheChance: .62, critChance: .65 } as const;
const number = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: value > 0 && value < .01 ? 6 : 2 });
const percent = (value: number) => `${number(value * 100)}%`;
const factor = (value: number) => `×${number(value)}`;
const change = (label: string, before: number, after: number, format = number, unit = "") => `${label} ${format(before)} → ${format(after)}${unit}`;
const differs = (before: number, after: number) => Math.abs(after - before) > 1e-9;

function statLine(key: Stat, before: GameStats, after: GameStats): string {
  const format = key in CAPS ? percent : key.endsWith("Multiplier") ? factor : number;
  const unit = key === "autoDamage" ? " 力/秒" : key === "clickDamage" ? " 力" : key === "inventoryCapacity" ? " 格" : "";
  return change(LABELS[key], before[key], after[key], format, unit);
}

function requirementsMet(state: GameState, definition: PurchaseDefinition): boolean {
  const requirements = definition.requires ? Array.isArray(definition.requires) ? definition.requires : [definition.requires] : [];
  return state.coresReached >= (definition.minCores ?? 0) && requirements.every((entry) => state.skills[entry.id] >= entry.level);
}

// Same ordinary-drop distribution as chooseTreasure; protocols add a separate rare bias.
function rareBias(state: GameState): number {
  return Math.min(.34, state.skills.archaeology * .018 + state.skills.rareMap * .025 + state.workers.archivist * .012);
}

export function describeSkillUpgrade(state: GameState, id: SkillId): SkillUpgradeDescription {
  const definition = SKILLS.find((entry) => entry.id === id)!, level = state.skills[id], maximum = definition.maxLevel!;
  if (id === "coreMastery" && level >= maximum) return { lines: [hasWon(state) ? "地心主宰已掌握 · 远征完成" : "地心主宰已掌握 · 全部产能 ×5"], note: hasWon(state) ? "远征已完成，作业已停止" : "仍需挖通内核才能完成远征", immediate: false, nextUnlocks: [], maxed: true };
  if (id === "coreMastery" && isFinaleExtraction(state)) return { lines: ["花费 10B（10000M）泥土完成远征", "完成后停止作业"], note: "需先掌握大地回响。购买后完成远征，可整理宝物或开启下一轮。", immediate: true, nextUnlocks: [], maxed: false };
  if (level >= maximum) return { lines: [`技能等级 L${level}/${maximum}`], note: "已满级，当前效果保留", immediate: false, nextUnlocks: [], maxed: true };
  const next: GameState = { ...state, skills: { ...state.skills, [id]: Math.min(maximum, level + 1) } };
  const before = getStats(state), after = getStats(next), keys = EFFECT_STATS[id], lines = keys.map((key) => statLine(key, before, after)), notes: string[] = [];
  let immediate = keys.some((key) => differs(before[key], after[key]));
  const add = (label: string, oldValue: number, newValue: number, format = number, unit = "") => lines.push(change(label, oldValue, newValue, format, unit));
  for (const key of keys) if (key in CAPS) {
    const cap = CAPS[key as keyof typeof CAPS];
    if (after[key] >= cap) notes.push(`${LABELS[key]}${before[key] >= cap ? "已封顶" : "达到上限"} ${percent(cap)}`);
  }
  if (keys.includes("autoDamage") && before.autoDamage === 0) notes.push("当前无挖土工，自动破岩暂不增加");

  if (id === "combo" || id === "shovelArc") {
    const strength = (value: GameState) => .018 + value.tools.resonator * .005 * (1 + value.workers.engineer * .08) + value.skills.combo * .004 + value.skills.shovelArc * .003;
    add("每层连击增幅", strength(state), strength(next), percent);
    notes.push(`当前 ${number(state.combo)} 连击；加成最多计算 25 层${state.combo <= 0 ? "，连击后生效" : ""}`);
    immediate = state.combo > 0 && differs(before.clickDamage, after.clickDamage);
  } else if (id === "overdrive") {
    add("18 连击时超载系数", 1 + level * .35, 1 + next.skills[id] * .35, factor);
    notes.push(`当前 ${number(state.combo)} 连击；${state.combo >= 18 ? "已达到" : "需达到"} 18 连击才生效`);
    immediate = state.combo >= 18 && differs(before.clickDamage, after.clickDamage);
  } else if (id === "comboGuard") {
    add("连击衰减", .85 * Math.max(.35, 1 - level * .12), .85 * Math.max(.35, 1 - next.skills[id] * .12), number, " 层/真实秒");
    notes.push(state.combo > 0 ? "减慢当前连击衰减，游戏倍速不加快此衰减" : "当前无连击，获得连击后减慢衰减");
    immediate = state.combo > 0;
  } else if (id === "steadyHands") {
    add("精准命中破岩", before.clickDamage * before.precisionMultiplier, after.clickDamage * after.precisionMultiplier, number, " 力");
    notes.push("仅命中矿脉精准点时生效；当前普通落点伤害不变"); immediate = false;
  } else if (id === "faultBurst") {
    add("暴击破岩", before.clickDamage * before.criticalMultiplier, after.clickDamage * after.criticalMultiplier, number, " 力");
    notes.push(`仅暴击时生效，当前暴击率 ${percent(before.critChance)}`); immediate = false;
  } else if (id === "toolNetwork") {
    const kinds = 1 + Object.entries(state.tools).filter(([key, count]) => key !== "striker" && count > 0).length;
    add("工具联网系数", 1 + kinds * level * .025, 1 + kinds * next.skills[id] * .025, factor);
    notes.push(`当前计入 ${kinds} 类工具，包含初始餐勺`);
  } else if (id === "coordination") {
    const kinds = Object.values(state.workers).filter((count) => count > 0).length;
    add("多组协同系数", 1 + kinds * level * .035, 1 + kinds * next.skills[id] * .035, factor);
    notes.push(`当前 ${kinds} 类雇员参与协同，包含支援工种`);
  } else if (id === "badgerBond" || id === "sporeTraining" || id === "golemAssembly") {
    const workerId = ({ badgerBond: "badger", sporeTraining: "sporeling", golemAssembly: "golem" } as const)[id], worker = WORKERS.find((entry) => entry.id === workerId)!;
    add(`${worker.name}训练系数`, 1 + level * .3, 1 + next.skills[id] * .3, factor);
    notes.push(state.workers[workerId] > 0 ? `作用于现有 ${state.workers[workerId]} 名${worker.name}` : `尚未雇佣${worker.name}，雇佣后生效`);
    immediate = state.workers[workerId] > 0 && differs(before.autoDamage, after.autoDamage);
  } else if (id === "rootChorus") {
    const aura = (value: GameState) => 1 + value.workers.rootkeeper * .08 * (1 + value.skills.rootChorus * .15);
    add("根脉全队系数", aura(state), aura(next), factor);
    notes.push(state.workers.rootkeeper > 0 ? `现有 ${state.workers.rootkeeper} 名根脉师；增益作用于挖土工` : "尚未雇佣根脉师，需根脉师与挖土工同时在场");
  } else if (id === "crew") {
    notes.push("同时缩短工人动作周期；手动变化来自现有队伍的协同破岩");
  } else if (id === "routePlanning") {
    notes.push("提高全队自动破岩数值，寻路与步行速度保持不变");
  } else if (id === "nightShift") {
    notes.push("同时参与在线作业与离线结算的自动破岩计算");
  } else if (id === "relicLore") {
    notes.push(state.relicFragments.length ? `现有 ${state.relicFragments.length} 块遗迹拼片的手动、自动与产土加成一同增强` : "当前没有遗迹拼片；发现拼片后增强其加成");
    immediate = state.relicFragments.length > 0 && immediate;
  } else if (id === "archaeology" || id === "rareMap") {
    const oldBias = rareBias(state), newBias = rareBias(next), tier3 = (bias: number) => TREASURE_TIER_CHANCES[2] + bias * .65, tier4 = (bias: number) => TREASURE_TIER_CHANCES[3] + bias * .35;
    if (id === "rareMap") {
      add("掉落中 L1 占比", TREASURE_TIER_CHANCES[0] - oldBias, TREASURE_TIER_CHANCES[0] - newBias, percent);
      add("掉落中 L3 占比", tier3(oldBias), tier3(newBias), percent); add("掉落中 L4 占比", tier4(oldBias), tier4(newBias), percent);
    } else {
      add("掉落中 L3+L4 占比", tier3(oldBias) + tier4(oldBias), tier3(newBias) + tier4(newBias), percent);
      const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex === state.layerIndex), pending = relic !== undefined && !state.relicFragments.includes(relic.id);
      const chance = (value: GameState) => pending ? Math.min(1, .018 + value.workers.archivist * .006 + value.skills.archaeology * .008) : 0;
      add("本层遗迹发现率", chance(state), chance(next), percent);
      immediate ||= differs(chance(state), chance(next));
      if (!pending) notes.push(relic ? "本层遗迹拼片已收集" : "本层没有待发现的遗迹拼片");
    }
    immediate ||= differs(oldBias, newBias);
    notes.push(`宝物等级按普通挖掘掉落计算，L2 固定 ${percent(TREASURE_TIER_CHANCES[1])}；总宝物发现率不变`);
    if (newBias >= .34) notes.push("稀有等级偏置已封顶 34%，部分容器与校准更早触顶");
  } else if (id === "cacheYield") {
    const reward = (value: GameState) => Math.round(getLayerDirt(value) * 18 * (1 + value.layerIndex * .15) * (1 + value.skills.cacheYield * .25));
    add("下次物资容器奖励", reward(state), reward(next), number, " 泥土");
    notes.push(`仅开启物资容器时结算，不乘产土系数；45 秒强化时长不变${state.sealedCaches > 0 ? `；现有 ${state.sealedCaches} 个容器` : "；当前没有容器"}`);
  } else if (id === "commandReserve" || id === "timeDilation" || id === "echoCast") {
    for (const command of FIELD_COMMANDS) {
      if (id === "commandReserve") add(`${command.name}消耗`, fieldCommandCost(state, command.id), fieldCommandCost(next, command.id), number, " 泥土");
      else {
        const duration = (value: GameState) => command.duration * (1 + value.skills.timeDilation * .2 + value.skills.echoCast * .15);
        add(`下次${command.name}持续`, duration(state), duration(next), number, " 秒");
      }
    }
    const available = FIELD_COMMANDS.some((command) => state.workers[command.requires as WorkerId] > 0);
    immediate = id === "commandReserve" && available;
    notes.push(id === "commandReserve" ? "按当前地层计算下次指令费用；不返还已花泥土" : "仅下次激活指令采用新时长，当前强化剩余时间不延长");
    if (!available) notes.push("尚未雇佣指令所需工人");
    if (id === "echoCast") notes.push("延长持续时间，不会重复施放");
  } else if (id === "commandAmplifier") {
    if (state.boosts.damage > 0) lines.push(`${statLine("clickDamage", before, after)}；${statLine("autoDamage", before, after)}`);
    else add("下次破岩强化系数", 2 + level * .15, 2 + next.skills[id] * .15, factor);
    if (state.boosts.yield > 0) lines.push(statLine("dirtMultiplier", before, after));
    else add("下次产土强化系数", 1.75 + level * .1, 1.75 + next.skills[id] * .1, factor);
    if (state.boosts.find > 0) {
      lines.push(statLine("findChance", before, after));
      if (after.findChance >= .92) notes.push("宝物发现率已封顶 92%");
    } else {
      const futureBefore = getStats({ ...state, boosts: { ...state.boosts, find: 1 } }), futureAfter = getStats({ ...next, boosts: { ...next.boosts, find: 1 } });
      add("下次强化后宝物发现率", futureBefore.findChance, futureAfter.findChance, percent);
      if (futureAfter.findChance >= .92) notes.push(`下次寻宝强化${futureBefore.findChance >= .92 ? "已封顶" : "将达到上限"} 92%，不会超出此上限`);
    }
    immediate = (["clickDamage", "autoDamage", "dirtMultiplier", "findChance"] as const).some((key) => differs(before[key], after[key]));
    notes.push(Object.values(state.boosts).some((seconds) => seconds > 0) ? "已开启的对应强化立即更新，未开启的在下次生效；剩余时长不变" : "当前未开启强化；下次对应强化生效，包含容器与事件给予的强化");
  }
  if (["planetPulse", "deepRitual", "earthSong", "coreMastery"].includes(id)) notes.push(change("出售系数也同步增强", before.saleMultiplier, after.saleMultiplier, factor));
  if (id === "coreMastery") notes.push("购买后仍需挖通内核，才能完成远征");
  if (before.atCore) { immediate = differs(before.saleMultiplier, after.saleMultiplier) || differs(before.inventoryCapacity, after.inventoryCapacity); notes.push("本轮已到地心，没有可挖地块；仍可出售与开箱，重生会重置本轮技能"); }
  const nextUnlocks = SKILLS.filter((entry) => state.skills[entry.id as SkillId] < (entry.maxLevel ?? Infinity) && !requirementsMet(state, entry) && requirementsMet(next, entry)).map((entry) => entry.name);
  return { lines: lines.slice(0, 3), note: notes.join("；"), immediate, nextUnlocks, maxed: false };
}
