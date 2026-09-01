import { describe, expect, it } from "vitest";
import { LAYERS } from "./content";
import { purchaseUpgrade } from "./actions";
import { getStats } from "./math";
import { dealDamage, manualDrill, prestige } from "./simulation";
import { createInitialState } from "./state";

describe("simulation", () => {
  it("breaks a rock and pays resources", () => {
    const state = createInitialState();
    dealDamage(state, state.blockHealth);
    expect(state.blockIndex).toBe(1);
    expect(state.dirt).toBeGreaterThan(0);
  });

  it("makes manual drilling stronger as impact upgrades are purchased", () => {
    const state = createInitialState();
    state.dirt = 999;
    const before = getStats(state).clickDamage;
    expect(purchaseUpgrade(state, "impact")).toBe(true);
    manualDrill(state);
    expect(getStats(state).clickDamage).toBeGreaterThan(before);
  });

  it("reaches a next layer after its finite rocks", () => {
    const state = createInitialState();
    dealDamage(state, 100_000);
    expect(state.layerIndex).toBeGreaterThan(0);
  });

  it("allows prestige only after the core", () => {
    const state = createInitialState();
    expect(prestige(state)).toBeNull();
    state.layerIndex = LAYERS.length;
    const next = prestige(state);
    expect(next?.coresReached).toBe(1);
    expect(next?.coreData).toBeGreaterThan(0);
  });
});
