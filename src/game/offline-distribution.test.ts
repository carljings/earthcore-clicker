import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "./content";
import { blockHealth, getStats } from "./math";
import { getAutomaticMiningBaseIncome } from "./mining-income";
import { dealDamage, estimateOffline } from "./simulation";
import { createInitialState } from "./state";
import type { GameState } from "./types";

function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function waitingState(): GameState {
  const state = createInitialState(0), layer = LAYERS[0];
  state.awaitingDescent = true;
  state.blockIndex = layer.blocks - 1;
  state.blockHealth = Math.ceil(blockHealth(layer, state.blockIndex, state.runRules) * 1.25);
  state.workers.crawler = 1;
  state.workers.archivist = 2;
  state.tools.scanner = 4;
  return state;
}

// Reference simulation rolls every actual block through gameplay's drop order.
// It shares no geometric waiting-time or batch-reward code with offline.ts.
function simulateBlockByBlock(state: GameState, seconds: number, random: () => number): void {
  let remaining = seconds;
  while (remaining > 0) {
    const stats = getStats(state), blockTime = state.blockHealth / stats.autoDamage;
    const timers = [state.eventSeconds, ...Object.values(state.boosts)].filter((value) => value > 0);
    const elapsed = Math.min(remaining, blockTime, ...timers);
    const income = getAutomaticMiningBaseIncome(state, stats) * elapsed;
    dealDamage(state, elapsed === blockTime ? state.blockHealth : stats.autoDamage * elapsed, false, random);
    state.dirt += income;
    state.eventSeconds = Math.max(0, state.eventSeconds - elapsed);
    if (state.eventSeconds === 0) state.activeEvent = null;
    for (const kind of ["damage", "yield", "find"] as const) state.boosts[kind] = Math.max(0, state.boosts[kind] - elapsed);
    remaining = Math.max(0, remaining - elapsed);
  }
}

function measurements(state: GameState): Record<string, number> {
  const stats = getStats(state);
  expect([state.dirt, state.blockHealth, state.eventSeconds, ...Object.values(state.boosts)].every((value) => Number.isFinite(value) && value >= 0)).toBe(true);
  expect([state.sealedCaches, state.runStats.blocksBroken, ...Object.values(state.inventory)].every((value) => Number.isSafeInteger(value) && value >= 0)).toBe(true);
  expect(stats.inventorySlotsUsed).toBeLessThanOrEqual(stats.inventoryCapacity);
  expect(state.discoveries.length).toBe(new Set(state.discoveries).size);
  expect(state.relicFragments.length).toBe(new Set(state.relicFragments).size);
  expect(state.awaitingDescent).toBe(true);
  expect(state.layerIndex).toBe(0);
  expect(state.runStats.blocksBroken).toBeGreaterThan(0);
  expect(state.eventSeconds).toBe(0);
  expect(Object.values(state.boosts)).toEqual([0, 0, 0]);
  return {
    dirt: state.dirt,
    blocks: state.runStats.blocksBroken,
    caches: state.sealedCaches,
    discoveries: state.discoveries.length,
    relics: state.relicFragments.length,
    ...Object.fromEntries(TREASURES.filter((item) => item.minLayer === state.layerIndex).map((item) => [item.id, state.inventory[item.id]]))
  };
}

describe("offline batch rewards match individual gameplay rolls", () => {
  const scenarios = [
    { name: "60 seconds with an empty backpack and undiscovered collection", seconds: 60, setup: waitingState },
    {
      name: "120 seconds with only one free inventory slot", seconds: 120,
      setup: () => {
        const state = waitingState();
        for (const item of TREASURES.filter((entry) => entry.minLayer !== state.layerIndex).slice(0, 9)) {
          state.inventory[item.id] = 1;
          state.discoveries.push(item.id);
        }
        return state;
      }
    },
    {
      name: "20 seconds from half a block with staggered event and boost expirations", seconds: 20,
      setup: () => {
        const state = waitingState();
        state.blockHealth /= 2;
        state.boosts = { damage: 4.3, yield: 9.7, find: 15.1 };
        state.activeEvent = "重力潮汐";
        state.eventSeconds = 6.2;
        return state;
      }
    }
  ];

  it.each(scenarios)("$name", ({ setup, seconds }) => {
    const samples = 600;
    const moments: Record<string, { means: number[]; squaredDeviations: number[] }> = {};
    for (let sample = 0; sample < samples; sample += 1) {
      const batch = setup(), reference = structuredClone(batch);
      estimateOffline(batch, seconds, seededRandom(100003 + sample * 7919));
      simulateBlockByBlock(reference, seconds, seededRandom(200003 + sample * 7907));
      [measurements(batch), measurements(reference)].forEach((values, side) => {
        for (const [name, value] of Object.entries(values)) {
          const moment = moments[name] ??= { means: [0, 0], squaredDeviations: [0, 0] };
          const difference = value - moment.means[side];
          moment.means[side] += difference / (sample + 1);
          moment.squaredDeviations[side] += difference * (value - moment.means[side]);
        }
      });
    }
    for (const [name, { means, squaredDeviations }] of Object.entries(moments)) {
      const standardError = Math.sqrt((squaredDeviations[0] + squaredDeviations[1]) / (samples * (samples - 1)));
      const roundoff = Math.max(1, ...means.map(Math.abs)) * 1e-10;
      expect(Math.abs(means[0] - means[1]), `${name}: batch mean ${means[0]}, individual mean ${means[1]}`).toBeLessThanOrEqual(6 * standardError + roundoff);
    }
  }, 20000);
});
