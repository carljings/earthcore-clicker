import { describe, expect, it } from "vitest";
import { activateFieldCommand, canActivateFieldCommand, fieldCommandCost, fieldCommandDuration, surveyCommandTiming } from "./actions";
import { getStats } from "./math";
import { advanceTime } from "./simulation";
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
    expect(surveyCommandTiming(state)).toBe("immediate");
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

describe("survey commands require an effective window", () => {
  function surveyState(engineers = 11) {
    const state = createInitialState(); state.layerIndex = 5; state.dirt = 1e8;
    state.tools.scanner = 12; state.workers.surveyor = 16; state.workers.engineer = engineers;
    return state;
  }

  it.each([0, 5, 60])("does not spend at the permanent cap with %s event seconds", (eventSeconds) => {
    const state = surveyState(16); state.research.geology = 2;
    if (eventSeconds) { state.activeEvent = "重力潮汐"; state.eventSeconds = eventSeconds; }
    const before = structuredClone(state); expect(getStats(state).findChance).toBe(.92);
    expect(surveyCommandTiming(state)).toBe("capped");
    expect(canActivateFieldCommand(state, "surveyPulse")).toBe(false);
    expect(activateFieldCommand(state, "surveyPulse")).toBe(false); expect(state).toEqual(before);
  });

  it("allows a currently capped survey when the event ends before the command", () => {
    const state = surveyState(), baseChance = getStats(state).findChance;
    state.activeEvent = "重力潮汐"; state.eventSeconds = 5;
    expect(surveyCommandTiming(state)).toBe("after-event");
    expect(getStats(state).findChance).toBe(.92); expect(activateFieldCommand(state, "surveyPulse")).toBe(true);
    advanceTime(state, 5.001, () => .99, []);
    expect(state.activeEvent).toBeNull(); expect(state.boosts.find).toBeCloseTo(39.999);
    expect(getStats(state).findChance).toBeGreaterThan(baseChance);
  });

  it.each([45, 60])("does not spend when %s event seconds cover the full command", (eventSeconds) => {
    const state = surveyState(); state.activeEvent = "重力潮汐"; state.eventSeconds = eventSeconds;
    const before = structuredClone(state);
    expect(surveyCommandTiming(state)).toBe("covered");
    expect(canActivateFieldCommand(state, "surveyPulse")).toBe(false);
    expect(activateFieldCommand(state, "surveyPulse")).toBe(false); expect(state).toEqual(before);
  });

  it.each([[1, 0, 54], [0, 1, 51.75], [1, 1, 60.75]])("includes dilation %s and echo %s in the useful window", (dilation, echo, duration) => {
    const state = surveyState(); state.activeEvent = "重力潮汐"; state.eventSeconds = 50;
    state.skills.timeDilation = dilation; state.skills.echoCast = echo;
    expect(surveyCommandTiming(state)).toBe("after-event"); expect(fieldCommandDuration(state, "surveyPulse")).toBeCloseTo(duration);
    expect(activateFieldCommand(state, "surveyPulse")).toBe(true); expect(state.boosts.find).toBeCloseTo(duration);
    advanceTime(state, 50.001, () => .99, []);
    expect(state.boosts.find).toBeGreaterThan(0); expect(getStats(state).findChance).toBe(.92);
  });

  it("continues to reject a command while a find boost is already active", () => {
    const state = surveyState(); state.boosts.find = 7; const before = structuredClone(state);
    expect(surveyCommandTiming(state)).toBe("immediate"); expect(state).toEqual(before);
    expect(activateFieldCommand(state, "surveyPulse")).toBe(false); expect(state).toEqual(before);
  });

  it("preserves even a small immediate benefit while a long gravity event is active", () => {
    const state = surveyState(10); state.activeEvent = "重力潮汐"; state.eventSeconds = 60;
    const chance = getStats(state).findChance, before = structuredClone(state);
    expect(surveyCommandTiming(state)).toBe("immediate"); expect(state).toEqual(before);
    expect(activateFieldCommand(state, "surveyPulse")).toBe(true);
    expect(getStats(state).findChance).toBeGreaterThan(chance);
  });

  it("reports candidate benefit independently of affordability", () => {
    const state = surveyState(); state.dirt = 0; const before = structuredClone(state);
    expect(surveyCommandTiming(state)).toBe("immediate"); expect(canActivateFieldCommand(state, "surveyPulse")).toBe(false);
    expect(state).toEqual(before);
  });
});
