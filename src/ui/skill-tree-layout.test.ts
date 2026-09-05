import { describe, expect, it } from "vitest";
import { SKILLS } from "../game/content";
import { buildSkillTreeLayout, SKILL_TREE_WORLD } from "./skill-tree-layout";

describe("compact branching skill-tree layout", () => {
  const layout = buildSkillTreeLayout(SKILLS), byId = new Map(layout.nodes.map((node) => [node.id, node]));

  it("positions every skill once inside the world", () => {
    expect(layout.nodes).toHaveLength(SKILLS.length);
    expect(new Set(layout.nodes.map((node) => `${node.x}:${node.y}`)).size).toBe(SKILLS.length);
    expect(layout.nodes.every((node) => node.x > 0 && node.x < SKILL_TREE_WORLD.width && node.y > 0 && node.y < SKILL_TREE_WORLD.height)).toBe(true);
  });

  it("places every dependent upgrade above its prerequisite", () => {
    for (const link of layout.links) expect(byId.get(link.from)!.y - byId.get(link.to)!.y).toBeGreaterThanOrEqual(140);
  });

  it("merges the three production masteries into the mystic tree", () => {
    const incoming = layout.links.filter((link) => link.to === "commandReserve").map((link) => link.from);
    expect(incoming).toEqual(["manualMastery", "autonomousSite", "deepCatalogue"]);
  });
});
