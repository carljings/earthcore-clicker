import { boostEffectValue, getStats } from "../game/math";
import type { FieldCommandId, GameState } from "../game/types";

export function commandEffectDescription(state: GameState, id: FieldCommandId): string {
  const number = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  if (id === "rally") return `主动与自动破岩 ×${number(boostEffectValue(state, "damage"))}`;
  if (id === "haulRush") return `挖掘产土 ×${number(boostEffectValue(state, "yield"))}`;
  const boosted = getStats({ ...state, boosts: { ...state.boosts, find: 1 } });
  return `宝物发现率 ${number(boosted.findChance * 100)}%`;
}
