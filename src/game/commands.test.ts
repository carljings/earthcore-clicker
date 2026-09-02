import { describe, expect, it } from "vitest";
import { activateFieldCommand, canActivateFieldCommand, fieldCommandCost } from "./actions";
import { createInitialState } from "./state";

describe("active field commands", () => {
  it("requires the matching worker and enough dirt", () => {
    const state = createInitialState();
    state.dirt = 10_000;
    expect(canActivateFieldCommand(state, "rally")).toBe(false);
    state.workers.crawler = 1;
    state.dirt = fieldCommandCost(state, "rally") - 1;
    expect(canActivateFieldCommand(state, "rally")).toBe(false);
  });

  it("spends dirt and activates the corresponding temporary boost", () => {
    const state = createInitialState();
    state.workers.crawler = 1;
    const cost = fieldCommandCost(state, "rally");
    state.dirt = cost + 50;
    expect(activateFieldCommand(state, "rally")).toBe(true);
    expect(state.dirt).toBe(50);
    expect(state.boosts.damage).toBe(20);
    expect(state.runStats.commandsUsed).toBe(1);
    expect(activateFieldCommand(state, "rally")).toBe(false);
  });

  it("maps hauling and surveying commands onto yield and find boosts", () => {
    const state = createInitialState();
    state.workers.hauler = 1; state.workers.surveyor = 1; state.dirt = 100_000;
    expect(activateFieldCommand(state, "haulRush")).toBe(true);
    expect(state.boosts.yield).toBe(30);
    expect(activateFieldCommand(state, "surveyPulse")).toBe(true);
    expect(state.boosts.find).toBe(45);
  });

  it("scales command cost with depth", () => {
    const state = createInitialState();
    const surfaceCost = fieldCommandCost(state, "rally");
    state.layerIndex = 3;
    expect(fieldCommandCost(state, "rally")).toBeGreaterThan(surfaceCost * 5);
  });

  it("applies spell-tree command discounts and duration upgrades", () => {
    const state = createInitialState(); state.workers.crawler = 1;
    const baseCost = fieldCommandCost(state, "rally"); state.skills.commandReserve = 2; state.skills.timeDilation = 2;
    const discounted = fieldCommandCost(state, "rally"); expect(discounted).toBeLessThan(baseCost);
    state.dirt = discounted; expect(activateFieldCommand(state, "rally")).toBe(true);
    expect(state.boosts.damage).toBe(28);
  });
});
