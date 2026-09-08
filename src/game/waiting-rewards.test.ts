import { describe, expect, it } from "vitest";
import { TREASURES } from "./content";
import { getStats } from "./math";
import { getBlockDirtReward } from "./mining-income";
import { dealDamage } from "./simulation";
import { createInitialState } from "./state";

function waitingState() {
  const state = createInitialState(0); state.awaitingDescent = true; state.blockIndex = 11; state.blockHealth = 83;
  state.relicFragments = ["surfaceRelic"];
  return state;
}

function budgetedRandom() {
  let seed = 45, calls = 0;
  return () => {
    if (++calls > 10_000) throw new Error("A large hit fell back to per-block processing");
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32;
  };
}

describe("large hits while waiting for descent", () => {
  it.each([false, true])("keeps fixed damage and rewards bounded without extra worker income (manual: %s)", (manual) => {
    const state = waitingState(); state.combo = 10; state.activeEvent = "磁暴前兆"; state.eventSeconds = 10;
    const pool = TREASURES.filter((item) => item.minLayer === 0);
    state.discoveries = pool.map((item) => item.id); for (const item of pool) state.inventory[item.id] = 1;
    const amount = 83 * 10_000_000 + 40, damage = amount * (manual ? 2 : 1), reward = getBlockDirtReward(state);
    const blocks = Math.floor(damage / 83), remainder = damage % 83;
    expect(dealDamage(state, amount, manual, budgetedRandom())).toBe(damage);
    expect(state.runStats.blocksBroken).toBe(blocks); expect(state.blockHealth).toBe(83 - remainder);
    expect(state.dirt).toBeCloseTo(reward * (blocks + .75 * remainder / 83), 4);
    expect(state.combo).toBe(manual ? 11 : 10);
  });

  it("does not amplify already committed damage when a huge strike discovers production bonuses", () => {
    const state = waitingState(); state.workers.crawler = 1; const before = getStats(state).autoDamage;
    const damage = 83 * 10_000_000;
    expect(dealDamage(state, damage, false, budgetedRandom())).toBe(damage);
    expect(state.runStats.blocksBroken).toBe(10_000_000); expect(state.blockHealth).toBe(83);
    expect(getStats(state).autoDamage).toBeGreaterThan(before);
    expect(state.discoveries.length).toBe(6);
  });
});
