import { describe, expect, it } from "vitest";
import { activateFieldCommand } from "../game/actions";
import { boostEffectValue, getStats } from "../game/math";
import { openCache } from "../game/simulation";
import { createInitialState } from "../game/state";
import { commandEffectDescription, commandUnavailableReason } from "./command-effects";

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

  it("explains permanent caps without pretending the player lacks money", () => {
    const state = createInitialState(); state.dirt = 1e9; state.tools.scanner = 12; state.workers.surveyor = 16; state.workers.engineer = 16; state.research.geology = 2;
    expect(getStats(state).findChance).toBe(.92); expect(commandUnavailableReason(state, "surveyPulse")).toContain("无需执行");
    expect(activateFieldCommand(state, "surveyPulse")).toBe(false);
  });

  it("distinguishes a covered duration from a later useful discovery boost", () => {
    const state = createInitialState(); state.dirt = 1e9; state.tools.scanner = 12; state.workers.surveyor = 16; state.workers.engineer = 11;
    state.activeEvent = "重力潮汐"; state.eventSeconds = 60;
    expect(commandUnavailableReason(state, "surveyPulse")).toContain("潮汐已覆盖本次时长");
    state.eventSeconds = 5;
    expect(commandUnavailableReason(state, "surveyPulse")).toBe(""); expect(commandEffectDescription(state, "surveyPulse")).toContain("潮汐结束后寻宝率 92%");
    expect(activateFieldCommand(state, "surveyPulse")).toBe(true);
    expect(commandUnavailableReason(state, "surveyPulse")).toBe(""); expect(commandEffectDescription(state, "surveyPulse")).not.toContain("潮汐结束后");
  });

  it("keeps ordinary useful commands free of an unrelated cap warning", () => {
    const state = createInitialState(); state.skills.fortune = 8;
    expect(commandUnavailableReason(state, "rally")).toBe(""); expect(commandUnavailableReason(state, "haulRush")).toBe("");
    expect(commandUnavailableReason(state, "surveyPulse")).toBe("");
  });
});
