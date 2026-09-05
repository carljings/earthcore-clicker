import type { PurchaseDefinition, PurchaseId, SkillId } from "../game/types";

export const SKILL_TREE_WORLD = { width: 2100, height: 2540 } as const;

interface BranchLayout {
  tag: string;
  name: string;
  note: string;
  centerX: number;
  rootY: number;
  stepY: number;
  width: number;
  labelY: number;
}

const BRANCHES: BranchLayout[] = [
  { tag: "手动树", name: "手动破岩", note: "工具 · 连击 · 暴击", centerX: 500, rootY: 2360, stepY: 140, width: 540, labelY: 2525 },
  { tag: "自动树", name: "自动经营", note: "工人 · 工具 · 离线", centerX: 1050, rootY: 2360, stepY: 140, width: 540, labelY: 2525 },
  { tag: "勘探树", name: "异常勘探", note: "宝物 · 容器 · 遗迹", centerX: 1600, rootY: 2360, stepY: 140, width: 540, labelY: 2525 },
  { tag: "秘术树", name: "地脉秘术", note: "三线汇合 · 终点 100 亿", centerX: 1050, rootY: 1380, stepY: 140, width: 600, labelY: 1480 },
];

export interface SkillTreeNodeLayout { id: PurchaseId; tag: string; x: number; y: number; depth: number; }
export interface SkillTreeLinkLayout { from: SkillId; to: PurchaseId; path: string; }
export interface SkillTreeRegionLayout { tag: string; name: string; note: string; x: number; y: number; }
export interface SkillTreeLayout { nodes: SkillTreeNodeLayout[]; links: SkillTreeLinkLayout[]; regions: SkillTreeRegionLayout[]; }

export function buildSkillTreeLayout(items: PurchaseDefinition[]): SkillTreeLayout {
  const byId = new Map(items.map((item) => [item.id, item])), positions = new Map<PurchaseId, SkillTreeNodeLayout>(), nodes: SkillTreeNodeLayout[] = [];
  const sourceOrder = new Map(items.map((item, index) => [item.id, index]));

  for (const branch of BRANCHES) {
    const branchItems = items.filter((item) => item.tag === branch.tag), depths = new Map<PurchaseId, number>();
    const depthOf = (item: PurchaseDefinition): number => {
      const existing = depths.get(item.id); if (existing !== undefined) return existing;
      const parents = requirementsOf(item).map((requirement) => byId.get(requirement.id)).filter((parent): parent is PurchaseDefinition => Boolean(parent && parent.tag === branch.tag));
      const depth = parents.length ? Math.max(...parents.map(depthOf)) + 1 : 0; depths.set(item.id, depth); return depth;
    };
    for (const item of branchItems) depthOf(item);
    const maxDepth = Math.max(0, ...depths.values());
    for (let depth = 0; depth <= maxDepth; depth += 1) {
      const level = branchItems.filter((item) => depths.get(item.id) === depth).sort((left, right) => {
        const parentCenter = (item: PurchaseDefinition) => {
          const parents = requirementsOf(item).map((requirement) => positions.get(requirement.id)).filter(Boolean) as SkillTreeNodeLayout[];
          return parents.length ? parents.reduce((sum, parent) => sum + parent.x, 0) / parents.length : branch.centerX;
        };
        return parentCenter(left) - parentCenter(right) || (sourceOrder.get(left.id) ?? 0) - (sourceOrder.get(right.id) ?? 0);
      });
      const spacing = level.length > 1 ? Math.min(180, branch.width / (level.length - 1)) : 0;
      level.forEach((item, index) => {
        const node = { id: item.id, tag: branch.tag, x: branch.centerX + (index - (level.length - 1) / 2) * spacing, y: branch.rootY - depth * branch.stepY, depth };
        positions.set(item.id, node); nodes.push(node);
      });
    }
  }

  const links: SkillTreeLinkLayout[] = [];
  for (const item of items) {
    const target = positions.get(item.id); if (!target) continue;
    for (const requirement of requirementsOf(item)) {
      const source = positions.get(requirement.id); if (!source) continue;
      const sourceY = source.y - 30, targetY = target.y + 30, bendY = sourceY + (targetY - sourceY) * .5;
      links.push({ from: requirement.id, to: item.id, path: `M ${source.x} ${sourceY} C ${source.x} ${bendY}, ${target.x} ${bendY}, ${target.x} ${targetY}` });
    }
  }
  return { nodes, links, regions: BRANCHES.map((branch) => ({ tag: branch.tag, name: branch.name, note: branch.note, x: branch.centerX, y: branch.labelY })) };
}

function requirementsOf(item: PurchaseDefinition): Array<{ id: SkillId; level: number }> {
  if (!item.requires) return [];
  return Array.isArray(item.requires) ? item.requires : [item.requires];
}
