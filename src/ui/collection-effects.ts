import { toggleEquippedTreasure } from "../game/actions";
import { TREASURES } from "../game/content";
import { getCollectionBonuses, getStats } from "../game/math";
import type { CollectionEffect, GameState, GameStats, TreasureId } from "../game/types";

type CollectionStat = "clickDamage" | "autoDamage" | "dirtMultiplier" | "saleMultiplier" | "findChance" | "cacheChance" | "critChance" | "eventDurationMultiplier";
export interface CollectionEquipDescription {
  action: "equip" | "unequip" | "unavailable";
  replaced?: TreasureId;
  changes: Array<{ stat: CollectionStat; before: number; after: number }>;
  lines: string[];
  note: string;
  benefit: boolean;
  caution: boolean;
}

const EFFECT_STATS: Record<CollectionEffect, CollectionStat[]> = {
  click: ["clickDamage"], auto: ["autoDamage", "clickDamage"], dirt: ["dirtMultiplier"], sale: ["saleMultiplier"],
  find: ["findChance"], cache: ["cacheChance"], crit: ["critChance"], event: ["eventDurationMultiplier"]
};
const LABELS: Record<CollectionStat, string> = {
  clickDamage: "手动破岩", autoDamage: "自动破岩", dirtMultiplier: "产土系数", saleMultiplier: "出售系数",
  findChance: "宝物发现率", cacheChance: "容器发现率", critChance: "暴击率", eventDurationMultiplier: "下次事件时长系数"
};
const CAPS = { findChance: .92, cacheChance: .62, critChance: .65 } as const;
const number = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
const differs = (before: number, after: number) => Math.abs(after - before) > 1e-9;
const eventDurationMultiplier = (state: GameState) => (1 + getCollectionBonuses(state).event) * (state.runModifier === "volatile" ? 1.65 : 1);

export function describeCollectionEquip(state: GameState, id: TreasureId): CollectionEquipDescription {
  const next: GameState = { ...state, equipped: [...state.equipped] };
  if (!toggleEquippedTreasure(next, id)) return { action: "unavailable", changes: [], lines: [], note: "尚未发现这件藏品，暂时无法装配", benefit: false, caution: true };
  const action = state.equipped.includes(id) ? "unequip" : "equip", replaced = action === "equip" ? state.equipped.find(entry => !next.equipped.includes(entry)) : undefined;
  const before: GameStats & { eventDurationMultiplier: number } = { ...getStats(state), eventDurationMultiplier: eventDurationMultiplier(state) };
  const after: GameStats & { eventDurationMultiplier: number } = { ...getStats(next), eventDurationMultiplier: eventDurationMultiplier(next) };
  const effects = [id, ...(replaced ? [replaced] : [])].map(treasure => TREASURES.find(entry => entry.id === treasure)!.effect);
  const relevant = new Set(effects.flatMap(effect => EFFECT_STATS[effect]));
  const changes = (Object.keys(LABELS) as CollectionStat[]).filter(stat => relevant.has(stat) || differs(before[stat], after[stat])).map(stat => ({ stat, before: before[stat], after: after[stat] }));
  const lines = changes.map(({ stat, before: oldValue, after: newValue }) => {
    const format = (value: number) => stat in CAPS ? `${number(value * 100)}%` : stat.endsWith("Multiplier") ? `×${number(value)}` : number(value);
    return `${LABELS[stat]} ${format(oldValue)} → ${format(newValue)}${stat === "autoDamage" ? " 力/秒" : stat === "clickDamage" ? " 力" : ""}`;
  });
  const notes: string[] = [];
  for (const { stat, before: oldValue, after: newValue } of changes) if (stat in CAPS) {
    const cap = CAPS[stat as keyof typeof CAPS];
    if (newValue >= cap) notes.push(`${LABELS[stat]}${oldValue >= cap ? "已封顶" : "达到上限"} ${number(cap * 100)}%${differs(oldValue, newValue) ? "" : "，本次不变"}`);
  }
  if (effects.includes("auto") && before.autoDamage === 0) notes.push("当前没有挖土工，装配或卸下不会改变自动破岩；雇佣挖土工后生效");
  if (relevant.has("eventDurationMultiplier")) notes.push(state.activeEvent && state.eventSeconds > 0 ? "当前事件倒计时不变，时长系数仅用于下次新事件" : "时长系数仅用于下次新事件");
  if (before.atCore) notes.push("已抵达地心，本轮挖掘与新事件已结束；挖掘数值仅为保留参数，出售仍可进行");
  if (relevant.has("saleMultiplier") && before.inventoryCount === 0) notes.push("当前背包为空，出售系数在有宝物出售时生效");
  const applicable = (stat: CollectionStat) => stat === "saleMultiplier" ? before.inventoryCount > 0 : stat !== "eventDurationMultiplier" && !before.atCore;
  const benefit = changes.some(change => change.after > change.before + 1e-9 && applicable(change.stat));
  const loss = changes.some(change => change.after < change.before - 1e-9);
  if (loss) notes.push(replaced ? `替换【${TREASURES.find(item => item.id === replaced)!.name}】会失去其装配加成，下降项见上方` : "卸下仅移除装配加成，发现奖励保留");
  const caution = notes.length > 0 || !benefit;
  if (changes.some(change => change.stat === "autoDamage")) notes.push("自动破岩为 ×1 理论值，实际作业还取决于工人接触和可挖地块");
  return { action, replaced, changes, lines, note: notes.join("；"), benefit, caution };
}
