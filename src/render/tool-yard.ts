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

export function chooseNearestOtherTool(tools: YardTool[], point: DrillPoint, excludedId?: string): YardTool | null {
  if (tools.length === 0) return null;
  const candidates = tools.filter((tool) => tool.id !== excludedId), pool = candidates.length ? candidates : tools;
  return pool.reduce<YardTool | null>((nearest, tool) => !nearest || Math.hypot(tool.x - point.x, tool.y - point.y) < Math.hypot(nearest.x - point.x, nearest.y - point.y) ? tool : nearest, null);
}

export function nextToolJumpPoint(tool: YardTool, jumpCount: number, contact?: DrillPoint): DrillPoint {
  const kindIndex = TOOL_ORDER.indexOf(tool.kind), step = Math.max(1, Math.floor(jumpCount)), fallbackAngle = fract(step * .61803398875 + tool.index * .173 + kindIndex * .219) * Math.PI * 2;
  let dx = tool.x - (contact?.x ?? tool.x), dy = tool.y - (contact?.y ?? tool.y), length = Math.hypot(dx, dy);
  if (length < .015) { dx = Math.cos(fallbackAngle); dy = Math.sin(fallbackAngle); length = 1; }
  let vx = dx / length, vy = dy / length; const distance = .19 + fract(step * .41421356237 + kindIndex * .137) * .08;
  if (tool.x + vx * distance < .1 || tool.x + vx * distance > .9) vx *= -1;
  if (tool.y + vy * distance < .14 || tool.y + vy * distance > .86) vy *= -1;
  let x = Math.max(.1, Math.min(.9, tool.x + vx * distance)), y = Math.max(.14, Math.min(.86, tool.y + vy * distance));
  if (Math.hypot(x - tool.x, y - tool.y) < .16) { x = Math.max(.1, Math.min(.9, tool.x - vy * .22)); y = Math.max(.14, Math.min(.86, tool.y + vx * .22)); }
  return { x: Math.round(x * 10_000) / 10_000, y: Math.round(y * 10_000) / 10_000 };
}

export function interpolateToolJump(from: DrillPoint, to: DrillPoint, progress: number): DrillPoint {
  const raw = Math.max(0, Math.min(1, (progress - .06) / .62)), eased = 1 - Math.pow(1 - raw, 3);
  return { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
}

export function shouldTriggerHoverDig(previousToolId: string | undefined, nextTool: YardTool | null, lastTriggeredAt: number | undefined, now: number, cooldownMs = 240): boolean {
  if (!nextTool || nextTool.id === previousToolId) return false;
  return lastTriggeredAt === undefined || now - lastTriggeredAt >= cooldownMs;
}

export function toolName(kind: ToolId): string {
  return kind === "striker" ? "旧餐勺" : kind === "resonator" ? "短柄铲" : kind === "scanner" ? "地质镐" : kind === "breaker" ? "重型铁锹" : kind === "capacitor" ? "电动耙" : "自动钻土机";
}

const fract = (value: number) => value - Math.floor(value);
