import { describe, expect, it } from "vitest";
import { activateFieldCommand } from "../game/actions";
import { boostEffectValue, getStats } from "../game/math";
import { openCache } from "../game/simulation";
import { createInitialState } from "../game/state";
import { commandEffectDescription } from "./command-effects";

describe("command text follows actual amplified effects", () => {
  it.each([0, 1, 2, 3])("matches real damage and yield at amplifier level %i", (level) => {
    const state = createInitialState(); state.dirt = 1e6; state.workers.crawler = 1; state.workers.hauler = 1; state.skills.commandAmplifier = level;
    const before = getStats(state);
    expect(activateFieldCommand(state, "rally")).toBe(true);
    expect(getStats(state).autoDamage / before.autoDamage).toBeCloseTo(boostEffectValue(state, "damage"));
    expect(commandEffectDescription(state, "rally")).toContain(`×${(2 + level * .15).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`);
    expect(activateFieldCommand(state, "haulRush")).toBe(true);
    expect(getStats(state).dirtMultiplier / before.dirtMultiplier).toBeCloseTo(boostEffectValue(state, "yield"));
    expect(commandEffectDescription(state, "haulRush")).toContain(`×${(1.75 + level * .1).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`);
    state.sealedCaches = 1; state.boosts.damage = 90;
    expect(openCache(state, "power")).toContain(`×${(2 + level * .15).toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`);
    expect(state.boosts.damage).toBe(90);
  });

  it("shows the actual capped find chance without activating it", () => {
    const state = createInitialState(); Object.assign(state.skills, { fortune: 2, eventCompass: 2, prospectorSpell: 2, deepCatalogue: 1, commandAmplifier: 3 });
    expect(commandEffectDescription(state, "surveyPulse")).toBe("宝物发现率 92%");
    expect(state.boosts.find).toBe(0);
  });
});
