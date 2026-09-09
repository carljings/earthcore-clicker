import { describe, expect, it } from "vitest";
import { unlockBadges } from "./actions";
import { getStats } from "./math";
import { guaranteeLayerRelic, maybeDiscoverRelic, prestige } from "./simulation";
import { createInitialState } from "./state";

describe("badges and relic mural progression", () => {
  it("finds at most one relic per layer and respects the discovery chance", () => {
    const state = createInitialState();
    expect(maybeDiscoverRelic(state, () => 1)).toBeNull();
    const found = maybeDiscoverRelic(state, () => 0);
    expect(found?.layerIndex).toBe(0);
    expect(state.relicFragments).toHaveLength(1);
    expect(maybeDiscoverRelic(state, () => 0)).toBeNull();
  });

  it("guarantees the current layer relic when the layer is cleared", () => {
    const state = createInitialState();
    state.layerIndex = 2;
    expect(guaranteeLayerRelic(state)?.layerIndex).toBe(2);
    expect(guaranteeLayerRelic(state)).toBeNull();
  });

  it("unlocks badge rewards once", () => {
    const state = createInitialState();
    state.runStats.blocksBroken = 1;
    const unlocked = unlockBadges(state);
    expect(unlocked.map((badge) => badge.id)).toContain("firstDig");
    expect(state.dirt).toBe(50);
    expect(unlockBadges(state)).toEqual([]);
    expect(state.dirt).toBe(50);
  });

  it("turns collected relics into small permanent production bonuses", () => {
    const state = createInitialState(); state.workers.crawler = 1;
    const before = getStats(state);
    state.relicFragments = ["surfaceRelic", "sedimentRelic", "mantleRelic"];
    const after = getStats(state);
    expect(after.clickDamage).toBeGreaterThan(before.clickDamage);
    expect(after.autoDamage).toBeGreaterThan(before.autoDamage);
    expect(after.dirtMultiplier).toBeGreaterThan(before.dirtMultiplier);
  });

  it("keeps mural fragments and badges after prestige", () => {
    const state = createInitialState();
    state.layerIndex = 7; state.skills.coreMastery = 1; state.relicFragments = ["surfaceRelic", "sedimentRelic"]; state.badges = ["firstDig"];
    const result = prestige(state, 2_000)!;
    expect(result.state.relicFragments).toEqual(state.relicFragments);
    expect(result.state.badges).toEqual(state.badges);
  });
});
