import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "../game/content";
import { openCache, sellAll } from "../game/simulation";
import { createInitialState } from "../game/state";
import { collectionProgress } from "./collection-progress";

describe("collection routes follow the actual layer pools", () => {
  it("starts with a complete map of layer counts and a local discovery goal", () => {
    const state = createInitialState(), progress = collectionProgress(state);
    expect(progress.layers).toHaveLength(LAYERS.length); expect(progress.current.name).toBe(LAYERS[0].name);
    expect(progress.layers.map(layer => layer.total)).toEqual([6, 6, 6, 6, 6, 6, 6]);
    expect(progress.totalFound).toBe(0); expect(progress.current.found).toBe(0); expect(progress.target).toBe("field");
    expect(progress.guidance).toContain("本层还有 6 种");
  });

  it.each([0, 3, 6])("records a real survey reward in layer %s and keeps it after sale", layerIndex => {
    const state = createInitialState(); state.layerIndex = layerIndex; state.sealedCaches = 1;
    openCache(state, "survey", () => 0);
    const found = collectionProgress(state);
    expect(found.current.found).toBe(1); expect(found.totalFound).toBe(1);
    expect(found.layers.filter(layer => layer.found > 0).map(layer => layer.index)).toEqual([layerIndex]);
    sellAll(state); expect(collectionProgress(state)).toEqual(found);
  });

  it("separates current, past and future layers without promising cross-layer drops", () => {
    const state = createInitialState(); state.layerIndex = 3; state.discoveries = [TREASURES[0].id, TREASURES[0].id];
    const progress = collectionProgress(state);
    expect(progress.totalFound).toBe(1); expect(progress.layers[0].found).toBe(1);
    expect(progress.layers[0].status).toContain("下一轮"); expect(progress.current.status).toContain("当前地层");
    expect(progress.layers[4].status).toContain("到达本层后");
  });

  it("makes the stay-or-descend decision explicit when a layer is cleared", () => {
    const state = createInitialState(); state.awaitingDescent = true;
    const progress = collectionProgress(state);
    expect(progress.guidance).toContain("可以留下继续寻找"); expect(progress.guidance).toContain("下潜后本轮无法返回");
    expect(progress.target).toBe("field"); expect(state.awaitingDescent).toBe(true);
  });

  it.each(["missing", "inner-core", "all"] as const)("keeps final extraction optional with %s collections", (collection) => {
    const state = createInitialState(); state.layerIndex = LAYERS.length - 1; state.awaitingDescent = true; state.sealedCaches = 4;
    if (collection !== "missing") state.discoveries = TREASURES.filter((item) => collection === "all" || item.minLayer === state.layerIndex).map((item) => item.id);
    const before = structuredClone(state), progress = collectionProgress(state);
    expect(progress.target).toBe("field"); expect(progress.guidance).toContain("10B"); expect(progress.guidance).toContain("购买地心主宰");
    expect(progress.guidance).not.toContain("下潜"); expect(progress.guidance).not.toContain("下一层"); expect(state).toEqual(before);
    if (collection === "missing") expect(progress.action).toContain("寻宝");
    if (collection === "all") expect(progress.guidance).toContain("所有藏品已集齐");
  });

  it.each([0, 6])("sends a complete layer %s back to valid progression", layerIndex => {
    const state = createInitialState(); state.layerIndex = layerIndex; state.discoveries = TREASURES.filter(item => item.minLayer === layerIndex).map(item => item.id);
    const progress = collectionProgress(state);
    expect(progress.current.complete).toBe(true); expect(progress.target).toBe("field");
    expect(progress.guidance).toContain(layerIndex === 6 ? "推进至地心" : "推进到下一层");
  });

  it("uses remaining core caches as an optional route, then switches to the next expedition", () => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.sealedCaches = 1;
    const before = structuredClone(state), progress = collectionProgress(state);
    expect(progress.current.index).toBe(LAYERS.length - 1); expect(progress.target).toBe("cache"); expect(progress.guidance).toContain("其他地层可在下一轮补齐");
    expect(state).toEqual(before);
    state.sealedCaches = 0;
    expect(collectionProgress(state).target).toBe("research"); expect(collectionProgress(state).guidance).toContain("挖掘已完成");
  });

  it("does not direct an already-complete inner-core collection to spend caches", () => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.sealedCaches = 10;
    state.discoveries = TREASURES.filter(item => item.minLayer === LAYERS.length - 1).map(item => item.id);
    expect(collectionProgress(state).target).toBe("research"); expect(state.sealedCaches).toBe(10);
  });

  it.each([0, LAYERS.length])("acknowledges all 42 discoveries at layer %s", layerIndex => {
    const state = createInitialState(); state.layerIndex = layerIndex; state.discoveries = TREASURES.map(item => item.id);
    const progress = collectionProgress(state);
    expect(progress.totalFound).toBe(42); expect(progress.layers.every(layer => layer.complete)).toBe(true);
    expect(progress.guidance).toContain("所有藏品已集齐"); expect(progress.target).toBe(layerIndex === 0 ? "field" : "research");
  });
});
