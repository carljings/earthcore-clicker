import { describe, expect, it } from "vitest";
import { canPurchase, getPurchaseLevel, purchase } from "./actions";
import { TOOLS, WORKERS } from "./content";
import { getStats } from "./math";
import { createInitialState, normalizeState } from "./state";
import type { ToolId, WorkerId } from "./types";

describe("finite shop quantities", () => {
  it.each([...TOOLS, ...WORKERS])("allows the last $id purchase and refuses further spending", (item) => {
    const state = createInitialState(); state.dirt = 1e15; const cap = item.maxLevel!;
    expect(Number.isInteger(cap)).toBe(true); expect(cap).toBeGreaterThan(0);
    if (item.id in state.tools) state.tools[item.id as ToolId] = cap - 1; else state.workers[item.id as WorkerId] = cap - 1;
    expect(purchase(state, item.id)).toBe(true); expect(getPurchaseLevel(state, item.id)).toBe(cap);
    const atCap = JSON.stringify(state); expect(canPurchase(state, item.id)).toBe(false); expect(purchase(state, item.id)).toBe(false); expect(JSON.stringify(state)).toBe(atCap);
  });

  it("retains old quantities, assets and full power when a save exceeds the new caps", () => {
    const state = createInitialState(); state.dirt = 987654; state.tools.striker = 40; state.workers.crawler = 35; state.workers.engineer = 20; state.inventory.amber = 7; state.blockHealth = 9;
    const before = getStats(state), restored = normalizeState(JSON.parse(JSON.stringify(state)));
    expect(restored.tools.striker).toBe(40); expect(restored.workers.crawler).toBe(35); expect(restored.workers.engineer).toBe(20);
    expect(restored.dirt).toBe(987654); expect(restored.inventory.amber).toBe(7); expect(restored.blockHealth).toBe(9);
    expect(getStats(restored).autoDamage).toBe(before.autoDamage); expect(getStats(restored).clickDamage).toBe(before.clickDamage);
    const saved = JSON.stringify(restored); expect(purchase(restored, "striker")).toBe(false); expect(purchase(restored, "crawler")).toBe(false); expect(JSON.stringify(restored)).toBe(saved);
  });
});
