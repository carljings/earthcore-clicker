import { WORKERS } from "../game/content";
import { getAutoWorkerContributions, getStats, type AutoWorkerKind } from "../game/math";
import type { GameState, WorkerId } from "../game/types";
import { archivistExtraBenefits } from "./purchase-preview";

export interface WorkerLedgerRow { id: WorkerId; name: string; count: number; direct: boolean; power: number; status: string; contribution: string; }
const number = (value: number) => value > 0 && value < .1 ? "<0.1" : value.toLocaleString("zh-CN", { maximumFractionDigits: 1 });
const status: Record<WorkerId, string> = { crawler: "走到工具旁接手挖土", sporeling: "弹跳追随工具翻土", golem: "重踏工具击碎硬土", badger: "叼起工具刨土", rootkeeper: "吟唱，增强全队自动作业", hauler: "推车运土，提高每次泥土收益", surveyor: "寻找宝物，提高出售收益", engineer: "校准工具，强化自动作业", archivist: "整理样本，寻找宝箱、高阶宝物与遗迹" };

export function workerLedger(state: GameState): WorkerLedgerRow[] {
  const stats = getStats(state), shares = getAutoWorkerContributions(state), total = Object.values(shares).reduce((sum, value) => sum + value, 0);
  return WORKERS.map((worker) => {
    const id = worker.id as WorkerId, count = state.workers[id], direct = id in shares, power = direct && total > 0 ? stats.autoDamage * shares[id as AutoWorkerKind] / total : 0;
    let contribution = `${number(power)} 力/秒`;
    if (!direct) {
      const without = getStats({ ...state, workers: { ...state.workers, [id]: 0 } });
      const gain = (after: number, before: number) => number(before > 0 ? (after / before - 1) * 100 : 0);
      if (id === "hauler") contribution = `产土 +${gain(stats.dirtMultiplier, without.dirtMultiplier)}%`;
      if (id === "surveyor") contribution = `寻宝 +${number((stats.findChance - without.findChance) * 100)}百分点 · 售价 +${gain(stats.saleMultiplier, without.saleMultiplier)}%`;
      if (id === "archivist") contribution = [`宝箱 +${number((stats.cacheChance - without.cacheChance) * 100)}百分点`, ...archivistExtraBenefits(state, 0, count)].join(" · ");
      if (id === "engineer") contribution = `工具系数 +${number(count * 8)}% · ${stats.autoDamage > 0 ? `自动 +${gain(stats.autoDamage, without.autoDamage)}%` : "自动待挖土工"}`;
      if (id === "rootkeeper") contribution = stats.autoDamage > 0 ? `自动 +${gain(stats.autoDamage, without.autoDamage)}%` : `根脉系数 +${number(count * 8 * (1 + state.skills.rootChorus * .15))}% · 待挖土工加入`;
    }
    return { id, name: worker.name, count, direct, power, status: status[id], contribution };
  });
}
