import { describe, expect, it } from "vitest";
import { createQaState } from "./qa-state";

describe("development visual fixtures", () => {
  it("creates a reproducible late-game scene with every tool and helper class", () => {
    const state = createQaState("late", 1_000)!;
    expect(state.layerIndex).toBe(5);
    expect(Object.values(state.tools).every((level) => level > 0)).toBe(true);
    expect(Object.values(state.workers).every((level) => level > 0)).toBe(true);
    expect(state.workers.badger).toBe(2);
    expect(state.combo).toBe(25);
    expect(state.sealedCaches).toBe(0);
    expect(state.activeEvent).toBeNull();
  });

  it("does not replace normal play without an explicit development stage", () => {
    expect(createQaState(null)).toBeNull();
    expect(createQaState("unknown")).toBeNull();
  });

  it("creates a clean restart fixture with every tile restored to grass", () => {
    const state = createQaState("fresh", 1_000)!;
    expect(state.dirt).toBe(0); expect(state.terrain).toHaveLength(140); expect(state.terrain.every((tile) => tile.stage === 0 && tile.health === 480)).toBe(true);
  });
});
