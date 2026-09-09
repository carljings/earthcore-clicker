import { SKILLS } from "../game/content";
import { costAtLevel } from "../game/math";
import type { GameState, SkillId } from "../game/types";

export function finaleGoal(state: GameState) {
  const nextRequired = (id: SkillId, level: number): SkillId | null => {
    if (state.skills[id] >= level) return null;
    const skill = SKILLS.find((item) => item.id === id)!;
    const requirements = skill.requires ? Array.isArray(skill.requires) ? skill.requires : [skill.requires] : [];
    for (const requirement of requirements) {
      const missing = nextRequired(requirement.id, requirement.level);
      if (missing) return missing;
    }
    return id;
  };
  const id = nextRequired("coreMastery", 1);
  if (!id) return null;
  const skill = SKILLS.find((item) => item.id === id)!;
  const cost = costAtLevel(skill.baseCost, skill.scale, state.skills[id]);
  return { id, name: skill.name, cost, shortfall: Math.max(0, cost - state.dirt) };
}
