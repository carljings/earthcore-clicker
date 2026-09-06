import { describe, expect, it } from "vitest";
import { advanceTime } from "./simulation";
import { createInitialState } from "./state";

function createTimedState(comboGuard = 0) {
  const state = createInitialState(0);
  state.combo = 40;
  state.skills.comboGuard = comboGuard;
  state.activeEvent = "地下空洞";
  state.eventSeconds = 30;
  state.boosts = { damage: 20, yield: 25, find: 35 };
  return state;
}

describe("simulation and real-time clocks", () => {
  it.each([0, 3])("keeps combo decay equal at ×1 and ×4 with comboGuard level %i", (comboGuard) => {
    const normal = createTimedState(comboGuard), accelerated = createTimedState(comboGuard);

    advanceTime(normal, 2, () => 1, [], 2);
    advanceTime(accelerated, 8, () => 1, [], 2);

    expect(normal.combo).toBeGreaterThan(0);
    expect(normal.combo).toBeLessThan(40);
    expect(accelerated.combo).toBeCloseTo(normal.combo);
    expect(normal.eventSeconds).toBe(28);
    expect(accelerated.eventSeconds).toBe(22);
    expect(normal.boosts).toEqual({ damage: 18, yield: 23, find: 33 });
    expect(accelerated.boosts).toEqual({ damage: 12, yield: 17, find: 27 });
  });

  it("still lets comboGuard preserve more combo over the same real duration", () => {
    const normal = createTimedState(), guarded = createTimedState(3);

    advanceTime(normal, 8, () => 1, [], 2);
    advanceTime(guarded, 8, () => 1, [], 2);

    expect(guarded.combo).toBeGreaterThan(normal.combo);
    expect(guarded.combo).toBeLessThan(40);
  });

  it.each([30, 40])("clears an expired event after %i game seconds", (seconds) => {
    const state = createTimedState();

    advanceTime(state, seconds, () => 1, [], seconds / 4);

    expect(state.eventSeconds).toBe(0);
    expect(state.activeEvent).toBeNull();
    expect(state.boosts.damage).toBe(0);
    expect(state.boosts.yield).toBe(0);
  });

  it("uses game seconds for the real-time clock when the fifth argument is omitted", () => {
    const legacy = createTimedState(3), explicit = createTimedState(3);

    advanceTime(legacy, 8, () => 1);
    advanceTime(explicit, 8, () => 1, undefined, 8);

    expect(legacy).toEqual(explicit);
  });
});
