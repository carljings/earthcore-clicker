import type { DrillPoint, ToolId } from "../game/types";

export interface YardTool extends DrillPoint {
  id: string;
  kind: ToolId;
  index: number;
  hitRadius: number;
  power: number;
  angle: number;
}

const TOOL_ORDER: ToolId[] = ["striker", "resonator", "scanner", "breaker", "capacitor", "extractor"];
const TOOL_LIMITS: Record<ToolId, number> = { striker: 16, resonator: 10, scanner: 8, breaker: 6, capacitor: 5, extractor: 4 };
const TOOL_POWER: Record<ToolId, number> = { striker: 1, resonator: 1.55, scanner: 1.9, breaker: 2.35, capacitor: 2.7, extractor: 3.2 };
const TOOL_RADIUS: Record<ToolId, number> = { striker: .052, resonator: .06, scanner: .06, breaker: .066, capacitor: .07, extractor: .075 };

export function layoutYardTools(levels: Record<ToolId, number>): YardTool[] {
  const tools: YardTool[] = [];
  for (const [kindIndex, kind] of TOOL_ORDER.entries()) {
    const visibleCount = Math.min(TOOL_LIMITS[kind], Math.max(0, Math.floor(levels[kind])) + (kind === "striker" ? 1 : 0));
    for (let index = 0; index < visibleCount; index += 1) {
      const sequence = tools.length;
      tools.push({
        id: `${kind}-${index}`,
        kind,
        index,
        x: sequence === 0 ? .38 : .1 + fract(sequence * .61803398875 + kindIndex * .173) * .8,
        y: sequence === 0 ? .58 : .16 + fract(sequence * .41421356237 + kindIndex * .271) * .7,
        hitRadius: TOOL_RADIUS[kind],
        power: TOOL_POWER[kind],
        angle: -.72 + fract(sequence * .754877666 + kindIndex * .19) * 1.44
      });
    }
  }
  return tools;
}

export function hitTestYardTool(tools: YardTool[], point: DrillPoint, aspectRatio = 1): YardTool | null {
  let winner: YardTool | null = null, winnerDistance = Number.POSITIVE_INFINITY;
  for (const tool of tools) {
    const dx = (tool.x - point.x) * Math.max(.55, aspectRatio), dy = tool.y - point.y, distance = Math.hypot(dx, dy);
    if (distance <= tool.hitRadius && distance < winnerDistance) { winner = tool; winnerDistance = distance; }
  }
  return winner;
}

export function resolveDigTarget(tools: YardTool[], point?: DrillPoint, aspectRatio = 1): DrillPoint | undefined {
  const tool = point ? hitTestYardTool(tools, point, aspectRatio) : tools[0];
  return tool ? { x: tool.x, y: tool.y } : undefined;
}

export function shouldTriggerHoverDig(previousToolId: string | undefined, nextTool: YardTool | null, lastTriggeredAt: number | undefined, now: number, cooldownMs = 240): boolean {
  if (!nextTool || nextTool.id === previousToolId) return false;
  return lastTriggeredAt === undefined || now - lastTriggeredAt >= cooldownMs;
}

export function toolName(kind: ToolId): string {
  return kind === "striker" ? "旧餐勺" : kind === "resonator" ? "短柄铲" : kind === "scanner" ? "地质镐" : kind === "breaker" ? "重型铁锹" : kind === "capacitor" ? "电动耙" : "自动钻土机";
}

const fract = (value: number) => value - Math.floor(value);
