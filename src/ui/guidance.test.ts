import { describe, expect, it } from "vitest";
import { TREASURES } from "../game/content";
import { formatNumber } from "../game/math";
import { getCacheWealthReward } from "../game/mining-income";
import { createInitialState } from "../game/state";
import { progressGoal } from "./guidance";

describe("next-step guidance", () => {
  it("puts core research ahead of a full backpack and unbought tools", () => {
    const state = createInitialState(); state.layerIndex = 7;
    for (const item of TREASURES.slice(0, 10)) state.inventory[item.id] = 1;
    expect(progressGoal(state).target).toBe("research");
  });

  it("keeps descent ahead of full inventory, first purchase, and first hire", () => {
    const state = createInitialState(); state.awaitingDescent = true;
    for (const item of TREASURES.slice(0, 10)) state.inventory[item.id] = 1;
    const goal = progressGoal(state);
    expect(goal.target).toBe("field"); expect(goal.action).toBe("查看下潜入口");
    expect(goal.summary).toContain("已勘通");
  });

  it("explains that a full bag still accepts existing stacks before promoting purchases", () => {
    const state = createInitialState();
    for (const item of TREASURES.slice(0, 10)) state.inventory[item.id] = 1;
    const before = structuredClone(state), goal = progressGoal(state);
    expect(goal.target).toBe("backpack"); expect(goal.summary).toContain("同种宝物仍可堆叠");
    expect(state).toEqual(before);
  });

  it.each([[0, "还差 24 泥土"], [20, "还差 4 泥土"], [23.5, "还差 <1 泥土"], [24, "已可购买"]] as const)("shows the actual first-spoon cost at %i dirt", (dirt, affordability) => {
    const state = createInitialState(); state.dirt = dirt;
    const goal = progressGoal(state);
    expect(goal).toMatchObject({ target: "tools", purchaseId: "striker", action: "查看旧餐勺" });
    expect(goal.summary).toContain("24 泥土"); expect(goal.summary).toContain(affordability);
  });

  it.each([0, 4])("chooses the cheapest unlocked direct worker at layer %i", (layerIndex) => {
    const state = createInitialState(); state.tools.striker = 1; state.dirt = 76; state.layerIndex = layerIndex;
    const goal = progressGoal(state);
    expect(goal).toMatchObject({ target: "workers", purchaseId: "sporeling", action: "查看孢子工" });
    expect(goal.summary).toContain("90 泥土"); expect(goal.summary).toContain("还差 14 泥土");
  });

  it("marks the first worker affordable without taking a purchase action", () => {
    const state = createInitialState(); state.tools.striker = 1; state.dirt = 90;
    const before = structuredClone(state);
    expect(progressGoal(state).summary).toContain("已可购买");
    expect(state).toEqual(before);
  });

  it("still guides a support-only crew toward its first digging worker", () => {
    const state = createInitialState(); state.layerIndex = 1; state.tools.striker = 1; state.workers.hauler = 1;
    expect(progressGoal(state)).toMatchObject({ target: "workers", purchaseId: "sporeling" });
  });

  it("links a sediment cache choice using its current real reward", () => {
    const state = createInitialState(); state.layerIndex = 1; state.tools.striker = 1; state.workers.crawler = 1; state.sealedCaches = 1;
    const before = structuredClone(state), goal = progressGoal(state);
    expect(goal.target).toBe("cache"); expect(goal.summary).toContain(formatNumber(getCacheWealthReward(state)));
    expect(state).toEqual(before);
  });

  it("keeps layer and crew context with a field return after the first purchases", () => {
    const state = createInitialState(); state.tools.striker = 2; state.workers.crawler = 1;
    expect(progressGoal(state)).toMatchObject({ summary: "表土层 · 工具 3 · 助手 1", target: "field", action: "返回挖土场" });
  });

  it("points to an earned reward before asking the player to save up for a worker", () => {
    const state = createInitialState(); state.tools.striker = 1; state.dirt = 23; state.runStats.itemsSold = 5;
    const before = structuredClone(state), goal = progressGoal(state);
    expect(goal).toMatchObject({ target: "contracts", contractId: "firstSale", action: "查看可领奖励" });
    expect(goal.summary).toContain("350 泥土"); expect(state).toEqual(before);
    state.claimedContracts.push("firstSale"); expect(progressGoal(state).target).toBe("workers");
  });

  it("keeps core, descent and full-bag navigation ahead of ready contracts", () => {
    const state = createInitialState(); state.runStats.itemsSold = 5;
    for (const item of TREASURES.slice(0, 10)) state.inventory[item.id] = 1;
    expect(progressGoal(state).target).toBe("backpack");
    state.awaitingDescent = true; expect(progressGoal(state).target).toBe("field");
    state.layerIndex = 7; expect(progressGoal(state).target).toBe("research");
  });
});
