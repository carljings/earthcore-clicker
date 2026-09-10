import { formatNumber } from "../game/math";

export function formatShortfall(amount: number): string {
  return amount > 0 && amount < 1 ? "<1" : formatNumber(Math.ceil(amount));
}
