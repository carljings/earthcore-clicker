import { describe, expect, it } from "vitest";
import { canPurchase, purchase } from "../game/actions";
import { createInitialState } from "../game/state";
import { finaleGoal } from "./finale-goal";
import { progressGoal } from "./guidance";

describe("finale skill guidance", () => {
  it("follows legal prerequisites all the way to the actual 10B transaction", () => {
    const state = createInitialState(); state.layerIndex = 6; state.awaitingDescent = true;
    for (let step = 0; step < 100; step += 1) {
      const before = structuredClone(state), goal = finaleGoal(state);
      expect(state).toEqual(before);
      if (!goal) break;
      expect(progressGoal(state)).toMatchObject({ target: "skills", purchaseId: goal.id });
      state.dirt = goal.cost;
      expect(canPurchase(state, goal.id)).toBe(true);
      expect(purchase(state, goal.id)).toBe(true);
      expect(state.dirt).toBe(0);
    }
    expect(state.skills.coreMastery).toBe(1);
    expect(state.layerIndex).toBe(7);
    expect(finaleGoal(state)).toBeNull();
  });

  it("uses spendable cash, and preserves an already owned prerequisite in older saves", () => {
    const state = createInitialState(); state.layerIndex = 6; state.awaitingDescent = true;
    state.skills.earthSong = 1; state.dirt = 49e6;
    expect(finaleGoal(state)).toMatchObject({ id: "coreMastery", cost: 1e10, shortfall: 9951e6 });
    expect(progressGoal(state).summary).toContain("10B");
    state.dirt = 1e10;
    expect(finaleGoal(state)?.shortfall).toBe(0);
    expect(state.skills.coreMastery).toBe(0);
  });
});
