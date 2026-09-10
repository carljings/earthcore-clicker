import { getPurchaseLevel, isContractReady } from "../game/actions";
import { CONTRACTS, LAYERS, TOOLS, WORKERS } from "../game/content";
import { costAtLevel, formatNumber, getStats, getWorkerBasePower } from "../game/math";
import { getCacheWealthReward } from "../game/mining-income";
import { isFinaleExtraction } from "../game/finale";
import { finaleGoal } from "./finale-goal";
import { formatShortfall } from "./shortfall";
import type { ContractId, GameState, PurchaseDefinition, PurchaseId, WorkerId } from "../game/types";

export const PURCHASE_UNLOCKS: Partial<Record<PurchaseId, number>> = { scanner: 1, breaker: 2, capacitor: 3, extractor: 4, hauler: 1, badger: 2, surveyor: 2, golem: 3, engineer: 3, rootkeeper: 4, archivist: 4 };

export interface ProgressGoal {
  summary: string;
  action: string;
  target: "research" | "field" | "backpack" | "tools" | "workers" | "cache" | "contracts" | "skills";
  purchaseId?: PurchaseId;
  contractId?: ContractId;
}

export function progressGoal(state: GameState): ProgressGoal {
  const stats = getStats(state), ownedTools = Object.values(state.tools).reduce((sum, count) => sum + count, 1), ownedWorkers = Object.values(state.workers).reduce((sum, count) => sum + count, 0);
  if (stats.atCore) return { summary: "已购买 10B 地心主宰，远征完成、作业停止；工具、工人和技能会在下一轮重置。", action: "查看研究与下一轮", target: "research" };
  if (isFinaleExtraction(state)) {
    const goal = finaleGoal(state);
    if (goal) return { summary: `地心冲刺 · 最终目标 10B 地心主宰；下一步${goal.name} · ${formatNumber(goal.cost)} 泥土 · ${goal.shortfall > 0 ? `还差 ${formatShortfall(goal.shortfall)}` : "已可购买"}`, action: `查看${goal.name}`, target: "skills", purchaseId: goal.id };
  }
  if (state.awaitingDescent) return { summary: "本层已勘通，可继续下潜", action: "查看下潜入口", target: "field" };
  if (stats.inventorySlotsUsed >= stats.inventoryCapacity) return { summary: "背包已满，新宝物需要空格；同种宝物仍可堆叠", action: "整理背包", target: "backpack" };
  const reward = CONTRACTS.find((contract) => isContractReady(state, contract.id));
  if (reward) return { summary: `${reward.name}已完成 · 可领取 ${reward.reward}`, action: "查看可领奖励", target: "contracts", contractId: reward.id };
  const purchaseGoal = (item: PurchaseDefinition, target: "tools" | "workers", label: string): ProgressGoal => {
    const cost = costAtLevel(item.baseCost, item.scale, getPurchaseLevel(state, item.id)), shortfall = Math.max(0, cost - state.dirt);
    return { summary: `${label}：${item.name} · ${formatNumber(cost)} 泥土 · ${shortfall > 0 ? `还差 ${formatShortfall(shortfall)} 泥土` : "已可购买"}`, action: `查看${item.name}`, target, purchaseId: item.id };
  };
  if (ownedTools < 2) return purchaseGoal(TOOLS.find(item => item.id === "striker")!, "tools", "再添一把工具");
  if (stats.autoDamage === 0) {
    const worker = WORKERS.filter(item => getWorkerBasePower(state, item.id as WorkerId) > 0 && (state.coresReached > 0 || state.layerIndex >= (PURCHASE_UNLOCKS[item.id] ?? 0)))
      .sort((a, b) => costAtLevel(a.baseCost, a.scale, getPurchaseLevel(state, a.id)) - costAtLevel(b.baseCost, b.scale, getPurchaseLevel(state, b.id)))[0];
    if (worker) return purchaseGoal(worker, "workers", "第一位挖掘工人");
  }
  if (state.layerIndex === 1 && state.sealedCaches > 0 && ownedWorkers <= 3) return { summary: `${LAYERS[state.layerIndex].name} · 物资箱可得 ${formatNumber(getCacheWealthReward(state))} 泥土`, action: "查看宝箱选择", target: "cache" };
  return { summary: `${LAYERS[state.layerIndex].name} · 工具 ${ownedTools} · 助手 ${ownedWorkers}`, action: "返回挖土场", target: "field" };
}
