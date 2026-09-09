import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "./content";
import { getStats } from "./math";
import { decodeEvent, resolveEvent } from "./simulation";
import { createInitialState } from "./state";
import type { GameState } from "./types";

const resolve = (state: GameState, mode: "push" | "decode", success: boolean) => mode === "push" ? resolveEvent(state, "push", () => success ? 0 : .99) : decodeEvent(state, success, () => 0);

describe.each(["push", "decode"] as const)("completed %s event feedback", (mode) => {
  function completedState() {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.blockHealth = 0;
    state.activeEvent = "化石富集"; state.eventSeconds = 12;
    state.boosts = { damage: 12, yield: 8, find: 6 };
    return state;
  }

  it.each([false, true])("awards useful loot without inactive boosts, full backpack: %s", (full) => {
    const state = completedState();
    if (full) for (const item of TREASURES.slice(0, 10)) { state.inventory[item.id] = 1; state.discoveries.push(item.id); }
    const boosts = { ...state.boosts }, count = getStats(state).inventoryCount, message = resolve(state, mode, true);
    expect(state.sealedCaches).toBe(mode === "push" ? 1 : 2);
    expect(getStats(state).inventoryCount).toBe(count + (full ? 0 : 1)); expect(state.boosts).toEqual(boosts);
    expect(message).toContain("异常容器"); expect(message).not.toMatch(/超载|强化|耐久/);
    if (full) expect(message).toContain("背包已满"); else expect(message).toContain("地核种子");
    expect(state.activeEvent).toBeNull(); expect(state.eventSeconds).toBe(0);
    const after = structuredClone(state); expect(resolve(state, mode, true)).toBeNull(); expect(state).toEqual(after);
  });

  it("ends an unsuccessful event without claiming that exhausted rock got stronger", () => {
    const state = completedState(), expected = structuredClone(state); expected.activeEvent = null; expected.eventSeconds = 0;
    const message = resolve(state, mode, false);
    expect(state).toEqual(expected); expect(message).toContain("无额外奖励"); expect(message).not.toContain("耐久");
    expect(resolve(state, mode, false)).toBeNull(); expect(state).toEqual(expected);
  });

  it.each([0, 120])("preserves pre-core success and longer existing boosts (%s seconds)", (seconds) => {
    const state = createInitialState(); state.activeEvent = "化石富集"; state.eventSeconds = 12;
    state.boosts.damage = seconds; state.boosts.yield = seconds;
    const message = resolve(state, mode, true), kind = mode === "push" ? "damage" : "yield", duration = mode === "push" ? 30 : 75;
    expect(state.boosts[kind]).toBe(Math.max(seconds, duration)); expect(state.sealedCaches).toBe(mode === "push" ? 1 : 2);
    expect(getStats(state).inventoryCount).toBe(1); expect(message).toMatch(/超载|强化/);
  });

  it("preserves the pre-core failure penalty", () => {
    const state = createInitialState(); state.activeEvent = "化石富集"; state.eventSeconds = 12; state.blockHealth = 100;
    expect(resolve(state, mode, false)).toContain("耐久"); expect(state.blockHealth).toBe(mode === "push" ? 120 : 111);
    expect(state.activeEvent).toBeNull(); expect(state.sealedCaches).toBe(0);
  });
});
