import { describe, expect, it } from "vitest";
import { EVENT_PUSH_SUCCESS_CHANCE, LAYERS, TREASURES } from "../game/content";
import { blockHealth, getStats } from "../game/math";
import { getAutomaticMiningBaseIncome, getBlockDirtReward, getMiningIncomeProjection } from "../game/mining-income";
import { resolveEvent } from "../game/simulation";
import { createInitialState } from "../game/state";
import { treasureTierChances } from "../game/treasure-chances";
import { describeEvent } from "./event-effects";

describe("event choices describe actual outcomes", () => {
  it("distinguishes fossil rock rewards from ordinary work income", () => {
    const state = createInitialState(); state.layerIndex = 5; state.blockHealth = blockHealth(LAYERS[5], 0); state.workers.crawler = 3;
    const reward = getBlockDirtReward(state), base = getAutomaticMiningBaseIncome(state), income = getMiningIncomeProjection(state).automaticPerSecond;
    state.activeEvent = "化石富集";
    expect(getBlockDirtReward(state)).toBe(reward * 1.5); expect(getAutomaticMiningBaseIncome(state)).toBe(base);
    expect(getMiningIncomeProjection(state).automaticPerSecond / income).toBeLessThan(1.1);
    const effect = describeEvent(state);
    expect(effect.summary).toBe("岩块奖励 ×1.5"); expect(effect.detail).toContain("基础作业入账不变");
  });

  it("describes gravity discovery probability without promising rarer tiers", () => {
    const state = createInitialState(), before = getStats(state), tiers = treasureTierChances(state);
    state.activeEvent = "重力潮汐";
    expect(getStats(state).findChance).toBeCloseTo(before.findChance + .14);
    expect(getStats(state).clickDamage / before.clickDamage).toBeCloseTo(.7); expect(treasureTierChances(state)).toEqual(tiers);
    const effect = describeEvent(state);
    expect(effect.summary).toBe("破岩 ×0.7 · 寻宝 8% → 22%"); expect(effect.detail).toContain("稀有度分布不变");
  });

  it("shows the cap when gravity cannot add any discovery chance", () => {
    const state = createInitialState(); state.tools.scanner = 40;
    const before = getStats(state).findChance; state.activeEvent = "重力潮汐";
    expect(getStats(state).findChance).toBe(before);
    expect(describeEvent(state).summary).toContain("92% → 92%"); expect(describeEvent(state).detail).toContain("已封顶");
  });

  it("uses the same success boundary as actual push outcomes", () => {
    const state = createInitialState(); state.activeEvent = "地下空洞"; state.eventSeconds = 20; state.blockHealth = 100;
    const effect = describeEvent(state), won = structuredClone(state), lost = structuredClone(state);
    expect(resolveEvent(won, "push", () => EVENT_PUSH_SUCCESS_CHANCE - .001)).toContain("超限成功");
    expect(won.sealedCaches).toBe(1); expect(won.boosts.damage).toBe(30); expect(won.activeEvent).toBeNull();
    expect(resolveEvent(lost, "push", () => EVENT_PUSH_SUCCESS_CHANCE)).toContain("超限失败");
    expect(lost.blockHealth).toBe(120); expect(lost.activeEvent).toBeNull();
    expect(effect.push).toContain(`${EVENT_PUSH_SUCCESS_CHANCE * 100}%`); expect(effect.push).toContain("32%"); expect(effect.push).toContain("剩余耐久 +20%");
    expect(effect.detail).toContain("提交解码结果会结束当前事件"); expect(effect.detail).toContain("保留效果继续作业"); expect(effect.detail).toContain("宝箱仍照常领取");
  });

  it("names the guaranteed sample and distinguishes a full existing stack", () => {
    const state = createInitialState(); state.activeEvent = "化石富集"; state.eventSeconds = 20;
    for (const item of TREASURES.filter(item => item.id !== "amber").slice(0, 10)) state.inventory[item.id] = 1;
    expect(describeEvent(state).secure).toContain("树脂琥珀"); expect(describeEvent(state).secure).toContain("背包无新格");
    expect(resolveEvent(state, "secure")).toContain("事件保留");
    state.inventory.amber = 2; state.inventory[TREASURES[1].id] = 0;
    expect(describeEvent(state).secure).not.toContain("背包无新格"); expect(resolveEvent(state, "secure")).toContain("树脂琥珀");
    expect(state.inventory.amber).toBe(3);
  });

  it("does not promise ongoing digging once the expedition is complete", () => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.activeEvent = "磁暴前兆";
    const before = structuredClone(state), effect = describeEvent(state);
    expect(effect.summary).toContain("本轮已完成"); expect(effect.detail).not.toContain("继续作业");
    expect(effect.push).not.toContain("游戏秒"); expect(effect.decode).not.toContain("游戏秒"); expect(state).toEqual(before);
  });

  it("leaves no stale event text when an event ends", () => {
    expect(Object.values(describeEvent(createInitialState())).every(value => value === "")).toBe(true);
  });
});
