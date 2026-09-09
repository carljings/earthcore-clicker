import { describe, expect, it } from "vitest";
import { purchaseResearch, toggleEquippedTreasure } from "./actions";
import { TREASURES } from "./content";
import { getStats } from "./math";
import { sellAll, sellTreasure } from "./simulation";
import { createInitialState } from "./state";
import type { GameState, RunModifier } from "./types";

function sellInPieces(state: GameState, amount: number): number {
  let income = 0;
  for (const item of TREASURES) while (state.inventory[item.id] > 0) income += sellTreasure(state, item.id, amount);
  return income;
}

describe("treasure sale values", () => {
  it("values 1000 amber after geology research at the same 20-per-item price for every sale action", () => {
    const state = createInitialState(0); state.dirt = 123.5; state.coreData = 1; state.inventory.amber = 1000; state.discoveries = ["amber"];
    expect(purchaseResearch(state, "geology")).toBe(true);
    const stats = getStats(state), before = structuredClone(state);
    expect(stats.saleMultiplier).toBeCloseTo(1.12);
    expect(stats.inventoryValue).toBe(20000);
    for (const mode of ["single", "stack", "all"] as const) {
      const sold = structuredClone(state);
      const income = mode === "all" ? sellAll(sold) : sellInPieces(sold, mode === "single" ? 1 : 1000);
      expect(income).toBe(20000); expect(sold.dirt).toBe(20123.5);
      expect(sold.inventory.amber).toBe(0); expect(sold.runStats.itemsSold).toBe(1000);
    }
    expect(state).toEqual(before);
  });

  it.each(["standard", "fractured", "abundant"] as RunModifier[])("matches mixed-inventory previews and receipts under %s modifiers, research, skills and equipped bonuses", (runModifier) => {
    const state = createInitialState(0); state.runModifier = runModifier; state.dirt = 54321.75;
    Object.assign(state.inventory, { amber: 11, seedLocket: 7, fossil: 5, pyriteRose: 3, ironPearl: 2, earthHeart: 1 });
    state.discoveries = TREASURES.filter(item => state.inventory[item.id] > 0).map(item => item.id);
    state.equipped = ["fossil", "ironPearl", "amber"];
    state.research.geology = 3; state.workers.surveyor = 2;
    Object.assign(state.skills, { appraisal: 2, market: 1, bulkSale: 1, deepCatalogue: 1, planetPulse: 1 });
    state.runStats.itemsSold = 17;
    const preview = getStats(state), before = structuredClone(state), expected = sellInPieces(structuredClone(state), 1);
    expect(preview.inventoryValue).toBe(expected);
    for (const group of [1, 4, Number.MAX_SAFE_INTEGER]) {
      const sold = structuredClone(state);
      expect(sellInPieces(sold, group)).toBe(expected);
      expect(sold.dirt - before.dirt).toBe(expected);
      expect(sold.runStats.itemsSold - before.runStats.itemsSold).toBe(preview.inventoryCount);
      expect(sold.discoveries).toEqual(before.discoveries); expect(sold.equipped).toEqual(before.equipped);
      expect(getStats(sold).inventoryValue).toBe(0);
    }
    const all = structuredClone(state); expect(sellAll(all)).toBe(expected);
    expect(all.dirt - before.dirt).toBe(expected); expect(all.runStats.itemsSold - before.runStats.itemsSold).toBe(preview.inventoryCount);
    expect(state).toEqual(before);
  });

  it("keeps the remaining preview equal to its eventual payout after a partial stack sale", () => {
    const state = createInitialState(0); state.research.geology = 1;
    state.inventory.amber = 1000; state.inventory.seedLocket = 7;
    const initialValue = getStats(state).inventoryValue;
    const firstReceipt = sellTreasure(state, "amber", 333);
    expect(firstReceipt).toBe(6660);
    const remainder = getStats(state).inventoryValue;
    expect(firstReceipt + remainder).toBe(initialValue);
    expect(sellAll(state)).toBe(remainder);
    expect(state.dirt).toBe(initialValue); expect(state.runStats.itemsSold).toBe(1007);
  });

  it("revalues unsold items when a collection bonus changes, without adjusting prior earnings", () => {
    const state = createInitialState(0); state.dirt = 4321.25; state.inventory.fossil = 5; state.discoveries = ["fossil"];
    const oldValue = getStats(state).inventoryValue;
    expect(toggleEquippedTreasure(state, "fossil")).toBe(true);
    expect(state.dirt).toBe(4321.25);
    const equippedValue = getStats(state).inventoryValue;
    expect(equippedValue).toBeGreaterThan(oldValue);
    expect(equippedValue).toBe(sellInPieces(structuredClone(state), 1));
    expect(sellAll(state)).toBe(equippedValue); expect(state.dirt).toBe(4321.25 + equippedValue);
  });

  it("leaves an empty backpack and the existing balance untouched", () => {
    const state = createInitialState(0); state.dirt = 123.75; state.runStats.itemsSold = 8;
    const before = structuredClone(state);
    expect(getStats(state).inventoryValue).toBe(0); expect(sellAll(state)).toBe(0);
    expect(sellTreasure(state, "amber", 100)).toBe(0); expect(state).toEqual(before);
  });
});
