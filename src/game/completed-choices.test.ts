import { describe, expect, it } from "vitest";
import { activateFieldCommand, canActivateFieldCommand } from "./actions";
import { LAYERS } from "./content";
import { getStats } from "./math";
import { calibrateCache, openCache } from "./simulation";
import { createInitialState } from "./state";

describe("choices after completing an expedition", () => {
  it.each(["rally", "haulRush", "surveyPulse"] as const)("does not spend dirt on an ineffective %s command", (id) => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.dirt = 1e9;
    state.workers.crawler = state.workers.hauler = state.workers.surveyor = 1;
    const before = structuredClone(state);
    expect(canActivateFieldCommand(state, id)).toBe(false); expect(activateFieldCommand(state, id)).toBe(false);
    expect(state).toEqual(before);
  });

  it("keeps a power cache rather than consuming it for an expired expedition", () => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.sealedCaches = 1;
    const before = structuredClone(state);
    expect(openCache(state, "power")).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it("still allows completed players to collect useful cache rewards", () => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.sealedCaches = 2;
    const boosts = { ...state.boosts };
    expect(openCache(state, "wealth")).not.toMatch(/强化|产土/); expect(state.dirt).toBeGreaterThan(0);
    expect(openCache(state, "survey", () => 0)).not.toMatch(/强化|发现率/); expect(getStats(state).inventoryCount).toBe(1);
    expect(state.sealedCaches).toBe(0);
    expect(state.boosts).toEqual(boosts);
  });

  it.each([[1, 2], [.7, 1], [.2, 0]])("keeps calibration rewards at score %s without promising inactive boosts", (score, itemCount) => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.sealedCaches = 1;
    state.boosts = { damage: 12, yield: 8, find: 6 };
    const boosts = { ...state.boosts };
    expect(calibrateCache(state, score, () => 0)).not.toMatch(/伤害|发现率|强化/);
    expect(getStats(state).inventoryCount).toBe(itemCount);
    if (score < .55) expect(state.dirt).toBeGreaterThan(0);
    expect(state.sealedCaches).toBe(0); expect(state.runStats.cachesOpened).toBe(1);
    expect(state.boosts).toEqual(boosts);
  });
});
