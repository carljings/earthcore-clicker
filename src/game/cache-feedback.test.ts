import { describe, expect, it } from "vitest";
import { TREASURES } from "./content";
import { boostEffectValue, getLayerDirt, getStats } from "./math";
import { getCacheWealthReward } from "./mining-income";
import { calibrateCache, openCache, storeTreasure } from "./simulation";
import { createInitialState } from "./state";

describe("cache reward feedback", () => {
  it("reports the exact wealth deposit, amplified yield and preserved duration", () => {
    const state = createInitialState(); state.layerIndex = 1; state.sealedCaches = 1;
    state.skills.commandAmplifier = 3; state.skills.cacheYield = 2; state.boosts.yield = 99.2;
    const before = state.dirt, reward = getCacheWealthReward(state);
    const message = openCache(state, "wealth")!;
    expect(state.dirt - before).toBe(reward); expect(state.boosts.yield).toBe(99.2);
    expect(message).toContain(`${reward.toLocaleString("zh-CN")} 泥土`);
    expect(message).toContain(`产土 ×${boostEffectValue(state, "yield")}`);
    expect(message).toContain("剩余 100 游戏秒"); expect(state.sealedCaches).toBe(0);
  });

  it("reports the stored survey item, actual capped chance and preserved duration", () => {
    const state = createInitialState(); state.sealedCaches = 1; state.boosts.find = 99.2;
    state.skills.commandAmplifier = 3; state.skills.fortune = 8; state.skills.deepCatalogue = 1;
    const message = openCache(state, "survey", () => 0)!;
    expect(state.inventory.amber).toBe(1); expect(state.boosts.find).toBe(99.2);
    expect(message).toContain("获得 L1 树脂琥珀");
    expect(getStats(state).findChance).toBe(.92); expect(message).toContain("宝物发现率 92%");
    expect(message).toContain("剩余 100 游戏秒"); expect(state.sealedCaches).toBe(0);
  });

  it("keeps a covered power cache and describes the existing amplified boost", () => {
    const state = createInitialState(); state.sealedCaches = 1; state.boosts.damage = 99.2; state.skills.commandAmplifier = 3;
    const before = structuredClone(state);
    const message = openCache(state, "power")!;
    expect(state.boosts.damage).toBe(99.2); expect(message).toContain(`伤害 ×${boostEffectValue(state, "damage")}`);
    expect(message).toContain("剩余 100 游戏秒"); expect(message).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it("uses the perfect threshold and reports each preserved boost duration", () => {
    const state = createInitialState(); state.sealedCaches = 1; state.boosts.damage = 120.4; state.boosts.find = 100.2; state.skills.commandAmplifier = 3;
    const message = calibrateCache(state, .85, () => 0)!;
    expect(message).toContain("完美校准"); expect(message).toContain(`伤害 ×${boostEffectValue(state, "damage")}`);
    expect(message).toContain("剩余 121 游戏秒"); expect(message).toContain("剩余 101 游戏秒");
    expect(state.boosts.damage).toBe(120.4); expect(state.boosts.find).toBe(100.2);
    expect(getStats(state).inventoryCount).toBe(2); expect(state.sealedCaches).toBe(0);
  });

  it.each([.55, .849])("reports successful calibration at score %s with a preserved survey boost", (score) => {
    const state = createInitialState(); state.sealedCaches = 1; state.boosts.find = 100.2;
    const message = calibrateCache(state, score, () => 0)!;
    expect(message).toContain("校准成功"); expect(message).not.toContain("完美校准");
    expect(message).toContain("剩余 101 游戏秒"); expect(state.boosts.find).toBe(100.2);
    expect(getStats(state).inventoryCount).toBe(1); expect(state.boosts.damage).toBe(0);
  });

  it("reports only the actual fallback deposit below the success threshold", () => {
    const state = createInitialState(); state.layerIndex = 1; state.sealedCaches = 1;
    const before = state.dirt, message = calibrateCache(state, .549, () => 0)!;
    const received = state.dirt - before;
    expect(received).toBe(Math.round(getLayerDirt(state) * 8));
    expect(message).toBe(`校准偏移：回收 ${received.toLocaleString("zh-CN")} 泥土`);
    expect(state.boosts.find).toBe(0); expect(getStats(state).inventoryCount).toBe(0);
    expect(state.sealedCaches).toBe(0);
  });

  it("keeps full-bag calibration caches when existing boosts cover every reward", () => {
    const state = createInitialState(); state.layerIndex = 6; state.sealedCaches = 2;
    for (const item of TREASURES.slice(0, 10)) storeTreasure(state, item);
    state.boosts.damage = 120; state.boosts.find = 110;
    const before = structuredClone(state);
    const perfect = calibrateCache(state, .85, () => .999)!;
    expect(perfect).toContain("2 件宝物未收入"); expect(perfect).not.toContain("获得 L");
    expect(perfect).toContain("宝箱已保留"); expect(state).toEqual(before);
    const normal = calibrateCache(state, .55, () => .999)!;
    expect(normal).toContain("背包已满，宝物未收入"); expect(normal).not.toContain("获得 L");
    expect(normal).toContain("宝箱已保留"); expect(getStats(state).inventoryCount).toBe(10);
    expect(state).toEqual(before);
  });
});
