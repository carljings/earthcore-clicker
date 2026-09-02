import { describe, expect, it } from "vitest";
import { WORKERS } from "./content";
import { getStats } from "./math";
import { createQaState } from "./qa-state";
import { createInitialState } from "./state";

describe("distinct worker archetypes", () => {
  it("offers nine worker types including three specialist creatures", () => {
    expect(WORKERS).toHaveLength(9);
    expect(WORKERS.map((worker) => worker.id)).toEqual(expect.arrayContaining(["sporeling", "golem", "rootkeeper"]));
    const state = createInitialState();
    expect(state.workers.sporeling).toBe(0); expect(state.workers.golem).toBe(0); expect(state.workers.rootkeeper).toBe(0);
  });

  it("gives diggers direct power and the rootkeeper a support multiplier", () => {
    const state = createInitialState(); state.workers.crawler = 1;
    const base = getStats(state).autoDamage;
    state.workers.sporeling = 1; const withSpore = getStats(state).autoDamage;
    state.workers.golem = 1; const withGolem = getStats(state).autoDamage;
    state.workers.rootkeeper = 1; const withAura = getStats(state).autoDamage;
    expect(withSpore).toBeGreaterThan(base); expect(withGolem).toBeGreaterThan(withSpore); expect(withAura).toBeGreaterThan(withGolem);
  });

  it("shows every new archetype in the late visual fixture", () => {
    const state = createQaState("late")!;
    expect(state.workers.sporeling).toBeGreaterThan(0); expect(state.workers.golem).toBeGreaterThan(0); expect(state.workers.rootkeeper).toBeGreaterThan(0);
  });
});
