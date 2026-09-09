import { boostEffectValue, getStats } from "../game/math";
import { surveyCommandTiming } from "../game/actions";
import type { FieldCommandId, GameState } from "../game/types";

export function commandEffectDescription(state: GameState, id: FieldCommandId): string {
  const number = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  if (id === "rally") return `主动与自动破岩 ×${number(boostEffectValue(state, "damage"))}`;
  if (id === "haulRush") return `挖掘产土 ×${number(boostEffectValue(state, "yield"))}`;
  const boosted = getStats({ ...state, boosts: { ...state.boosts, find: 1 } });
  if (state.boosts.find <= 0 && surveyCommandTiming(state) === "after-event") {
    const later = getStats({ ...state, activeEvent: null, boosts: { ...state.boosts, find: 1 } });
    return `当前寻宝率 ${number(getStats(state).findChance * 100)}%，潮汐结束后寻宝率 ${number(later.findChance * 100)}%`;
  }
  return `宝物发现率 ${number(boosted.findChance * 100)}%`;
}

export function commandUnavailableReason(state: GameState, id: FieldCommandId): string {
  if (id !== "surveyPulse" || state.boosts.find > 0) return "";
  const timing = surveyCommandTiming(state);
  return timing === "capped" ? "寻宝率已达92%上限，无需执行" : timing === "covered" ? "潮汐已覆盖本次时长，暂无需执行" : "";
}
