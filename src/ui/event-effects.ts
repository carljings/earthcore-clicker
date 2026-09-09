import { EVENT_PUSH_SUCCESS_CHANCE, LAYERS, TREASURES } from "../game/content";
import { getStats } from "../game/math";
import type { GameState } from "../game/types";

export function describeEvent(state: GameState): { summary: string; detail: string; secure: string; push: string; decode: string } {
  if (!state.activeEvent) return { summary: "", detail: "", secure: "", push: "", decode: "" };
  const stats = getStats(state), percent = (value: number) => (value * 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  let summary = "", detail = "";
  if (state.activeEvent === "化石富集") { summary = "岩块奖励 ×1.5"; detail = "翻动和挖穿岩块的奖励提高，基础作业入账不变。"; }
  if (state.activeEvent === "地下空洞") summary = "手动与自动破岩 ×1.5";
  if (state.activeEvent === "磁暴前兆") summary = "手动破岩 ×2";
  if (state.activeEvent === "热脉喷涌") summary = "挖掘产土 ×1.6";
  if (state.activeEvent === "重力潮汐") {
    const before = getStats({ ...state, activeEvent: null }).findChance;
    summary = `破岩 ×0.7 · 寻宝 ${percent(before)}% → ${percent(stats.findChance)}%`;
    detail = stats.findChance === before ? "寻宝率已封顶，当前不再增加。" : "更容易发现宝物，宝物稀有度分布不变。";
  }
  if (stats.atCore) { summary = "本轮已完成 · 可领取事件奖励"; detail = "临时强化不再推进挖掘。"; }
  const sample = TREASURES.find((item) => item.minLayer === Math.min(state.layerIndex, LAYERS.length - 1) && item.rarity === "普通")!;
  const blocked = state.inventory[sample.id] === 0 && stats.inventorySlotsUsed >= stats.inventoryCapacity;
  const secure = `1 件${sample.name} · ${blocked ? "背包无新格，腾格后可领取" : "无法收入时保留事件"}`;
  const push = `${percent(EVENT_PUSH_SUCCESS_CHANCE)}%：宝物＋1 箱${stats.atCore ? "" : "＋30 游戏秒超载"}；${Math.round((1 - EVENT_PUSH_SUCCESS_CHANCE) * 100)}%：${stats.atCore ? "无奖励" : "岩块剩余耐久 +20%"}`;
  const decode = `记对：宝物＋2 箱${stats.atCore ? "" : "＋75 游戏秒产土强化"}；记错：${stats.atCore ? "无奖励" : "岩块剩余耐久 +10%"}`;
  return { summary, detail: `${detail}封存成功、执行超限或提交解码结果会结束当前事件；${stats.atCore ? "也可稍后处理。" : "也可以保留效果继续作业。"}宝物可叠入已有物品。超限/解码成功时，放不下的宝物会错过，宝箱仍照常领取。`, secure, push, decode };
}
