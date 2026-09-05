import { describe, expect, it } from "vitest";
import { getStats } from "../game/math";
import { createInitialState } from "../game/state";
import { workerLedger } from "./worker-ledger";
import { previewPurchase, productionSignature, purchaseBenefit } from "./purchase-preview";

describe("truthful crew contributions and purchase previews", () => {
  it.each([1, 2] as const)("splits total automatic production once under run rules %s", (rules) => {
    const state = createInitialState(); state.runRules = rules;
    for (const id of Object.keys(state.workers) as Array<keyof typeof state.workers>) state.workers[id] = 3;
    state.skills.crew = 4; state.skills.badgerBond = 2; state.skills.rootChorus = 3; state.research.automation = 2;
    const rows = workerLedger(state);
    expect(rows.filter((row) => row.direct)).toHaveLength(4);
    expect(rows.filter((row) => !row.direct)).toHaveLength(5);
    expect(rows.reduce((sum, row) => sum + row.power, 0)).toBeCloseTo(getStats(state).autoDamage, 7);
    expect(rows.find((row) => row.id === "crawler")!.power).toBeLessThan(getStats(state).autoDamage);
    expect(rows.find((row) => row.id === "rootkeeper")!.contribution).toContain("34.8%");
  });

  it("shows capped probabilities and true marginal hauling gains", () => {
    const state = createInitialState(); state.workers.hauler = 2; state.skills.logistics = 2; state.skills.fortune = 8; state.skills.deepCatalogue = 1; state.boosts.find = 20; state.workers.archivist = 51;
    expect(purchaseBenefit(state, "hauler")).toContain("9.2%");
    expect(purchaseBenefit(state, "scanner")).toBe("场上工具 +1 件");
    expect(purchaseBenefit(state, "archivist")).toBe("本层遗迹发现 +0.6百分点");
  });

  it("keeps worker training in each direct share while applying team bonuses only once", () => {
    const state = createInitialState();
    Object.assign(state.workers, { crawler: 2, sporeling: 3, golem: 4, badger: 5, engineer: 3, rootkeeper: 2 });
    Object.assign(state.skills, { sporeTraining: 2, golemAssembly: 3, badgerBond: 4, coordination: 3, toolNetwork: 4 });
    state.boosts.damage = 10; state.activeEvent = "地下空洞"; state.runModifier = "fractured";
    const rows = workerLedger(state), crawler = rows.find((row) => row.id === "crawler")!.power;
    expect(rows.find((row) => row.id === "sporeling")!.power / crawler).toBeCloseTo(3 * 2.4 * 1.6 / (2 * 3.6));
    expect(rows.find((row) => row.id === "golem")!.power / crawler).toBeCloseTo(4 * 12 * 1.9 / (2 * 3.6));
    expect(rows.find((row) => row.id === "badger")!.power / crawler).toBeCloseTo(5 * 5.2 * 2.2 / (2 * 3.6));
    expect(rows.reduce((sum, row) => sum + row.power, 0)).toBeCloseTo(getStats(state).autoDamage, 7);
  });

  it("includes losing a worker category when measuring support against an absent type", () => {
    const state = createInitialState();
    Object.assign(state.workers, { crawler: 1, rootkeeper: 3, engineer: 2, hauler: 2, surveyor: 2, archivist: 2 });
    Object.assign(state.skills, { rootChorus: 2, coordination: 3, logistics: 2 });
    const rows = workerLedger(state);
    expect(rows.find((row) => row.id === "rootkeeper")!.contribution).toBe("自动 +40.2%");
    expect(rows.find((row) => row.id === "engineer")!.contribution).toBe("工具系数 +16% · 自动 +32.5%");
    expect(rows.find((row) => row.id === "hauler")!.contribution).toBe("产土 +22.6%");
    expect(rows.find((row) => row.id === "surveyor")!.contribution).toBe("寻宝 +2.8百分点 · 售价 +16%");
    expect(rows.find((row) => row.id === "archivist")!.contribution).toBe("宝箱 +2.4百分点 · 挖掘宝物高阶占比 +2.4百分点 · 本层遗迹发现 +1.2百分点");
  });

  it("keeps support-only crews at zero direct production and explains their pending effect", () => {
    const state = createInitialState(); state.workers.engineer = 2; state.workers.rootkeeper = 3;
    const rows = workerLedger(state);
    expect(rows.every((row) => row.power === 0)).toBe(true);
    expect(rows.find((row) => row.id === "engineer")!.contribution).toBe("工具系数 +16% · 自动待挖土工");
    expect(rows.find((row) => row.id === "rootkeeper")!.contribution).toBe("根脉系数 +24% · 待挖土工加入");
    expect(rows.every((row) => !/NaN|Infinity/u.test(row.contribution))).toBe(true);
  });

  it("previews one purchase without charging or modifying the live save", () => {
    const state = createInitialState(); state.dirt = 1000; const before = JSON.stringify(state);
    expect(previewPurchase(state, "crawler").autoDamage).toBeGreaterThan(0);
    expect(previewPurchase(state, "appraisal").inventoryCapacity).toBe(13);
    expect(JSON.stringify(state)).toBe(before);
  });

  it("refreshes production previews for training, collections, rules and boost transitions", () => {
    const state = createInitialState(), base = productionSignature(state);
    state.dirt += 999; state.boosts.damage = 0;
    expect(productionSignature(state)).toBe(base);
    state.skills.sporeTraining = 2; expect(productionSignature(state)).not.toBe(base);
    const trained = productionSignature(state); state.boosts.damage = 5;
    expect(productionSignature(state)).not.toBe(trained);
    const boosted = productionSignature(state); state.boosts.damage = 4;
    expect(productionSignature(state)).toBe(boosted);
  });
});
