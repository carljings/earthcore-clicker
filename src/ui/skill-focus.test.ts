import { describe, expect, it } from "vitest";
import { SKILLS } from "../game/content";
import { createInitialState } from "../game/state";
import { isSkillRevealed, skillVisualState } from "./upgrades";

const skill = (id: string) => SKILLS.find((entry) => entry.id === id)!;

describe("skill-tree progressive focus", () => {
  it("separates available roots, near prerequisites, and distant locked nodes", () => {
    const state = createInitialState();
    expect(skillVisualState(state, skill("force"))).toBe("available");
    expect(skillVisualState(state, skill("tempo"))).toBe("near");
    expect(skillVisualState(state, skill("critical"))).toBe("locked");
  });

  it("promotes affordable nodes to ready and preserves unlocked-but-expensive nodes", () => {
    const state = createInitialState(); state.dirt = 100;
    expect(skillVisualState(state, skill("force"))).toBe("ready");
    state.skills.force = 2; state.dirt = 0;
    expect(skillVisualState(state, skill("tempo"))).toBe("available");
    expect(skillVisualState(state, skill("critical"))).toBe("near");
    state.dirt = 1_000;
    expect(skillVisualState(state, skill("tempo"))).toBe("ready");
  });

  it("marks completed and prerequisite-gated goals distinctly", () => {
    const state = createInitialState(); state.skills.force = 8;
    expect(skillVisualState(state, skill("force"))).toBe("maxed");
    expect(skillVisualState(state, skill("coreMastery"))).toBe("locked");
    state.skills.earthSong = 1; expect(skillVisualState(state, skill("coreMastery"))).toBe("available");
    state.dirt = 10_000_000_000; expect(skillVisualState(state, skill("coreMastery"))).toBe("ready");
  });

  it("reveals new branches only after their dependency level is reached", () => {
    const state = createInitialState();
    expect(isSkillRevealed(state, skill("force"))).toBe(true);
    expect(isSkillRevealed(state, skill("tempo"))).toBe(false);
    state.skills.force = 1;
    expect(isSkillRevealed(state, skill("tempo"))).toBe(false);
    state.skills.force = 2;
    expect(isSkillRevealed(state, skill("tempo"))).toBe(true);
    expect(isSkillRevealed(state, skill("combo"))).toBe(true);
    expect(isSkillRevealed(state, skill("critical"))).toBe(false);
    state.skills.combo = 2;
    expect(isSkillRevealed(state, skill("critical"))).toBe(true);
    state.skills.earthbreaker = 2; state.skills.faultBurst = 3;
    expect(isSkillRevealed(state, skill("manualMastery"))).toBe(false);
    state.skills.earthbreaker = 3;
    expect(isSkillRevealed(state, skill("manualMastery"))).toBe(true);
    state.skills.manualMastery = 1; state.skills.autonomousSite = 1; state.skills.deepCatalogue = 1;
    expect(isSkillRevealed(state, skill("commandReserve"))).toBe(true);
  });
});
