import { describe, expect, it } from "vitest";
import { SKILLS } from "../game/content";
import type { SkillId } from "../game/types";
import { SKILL_SIGILS, skillSigil, skillSigilSvg } from "./skill-sigils";

describe("skill sigils", () => {
  it("covers every skill with a compact two-character mark", () => {
    expect(Object.keys(SKILL_SIGILS)).toHaveLength(SKILLS.length);
    for (const item of SKILLS) expect(skillSigil(item.id as SkillId)).toMatch(/^.{2}$/u);
  });

  it("keeps every mark unique inside its branch", () => {
    for (const tag of new Set(SKILLS.map((item) => item.tag))) {
      const marks = SKILLS.filter((item) => item.tag === tag).map((item) => skillSigil(item.id as SkillId));
      expect(new Set(marks).size).toBe(marks.length);
    }
  });

  it("provides distinct original pictograms for all skill points", () => {
    const icons = SKILLS.map((item) => skillSigilSvg(item.id as SkillId));
    expect(new Set(icons).size).toBe(SKILLS.length);
    expect(icons.every((icon) => icon.startsWith('<svg viewBox="0 0 28 28"') && !icon.includes("undefined"))).toBe(true);
  });
});
