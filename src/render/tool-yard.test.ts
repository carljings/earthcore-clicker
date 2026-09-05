import { describe, expect, it } from "vitest";
import { chooseNearestOtherTool, hitTestYardTool, interpolateToolJump, layoutYardTools, nextToolJumpPoint, resolveDigTarget, toolName } from "./tool-yard";
import type { ToolId } from "../game/types";

const levels = (overrides: Partial<Record<ToolId, number>> = {}): Record<ToolId, number> => ({ striker: 0, resonator: 0, scanner: 0, breaker: 0, capacitor: 0, extractor: 0, ...overrides });

describe("physical tool yard", () => {
  it("always places the free starting spoon and adds one entity per purchase", () => {
    expect(layoutYardTools(levels())).toHaveLength(1);
    const tools = layoutYardTools(levels({ striker: 2, resonator: 1, scanner: 1 }));
    expect(tools.filter((tool) => tool.kind === "striker")).toHaveLength(3);
    expect(tools.filter((tool) => tool.kind === "resonator")).toHaveLength(1);
    expect(tools.filter((tool) => tool.kind === "scanner")).toHaveLength(1);
  });

  it("keeps positions stable and caps only the rendered crowd", () => {
    const first = layoutYardTools(levels({ striker: 99, resonator: 99 })), second = layoutYardTools(levels({ striker: 99, resonator: 99 }));
    expect(first).toEqual(second);
    expect(first.filter((tool) => tool.kind === "striker")).toHaveLength(16);
    expect(first.filter((tool) => tool.kind === "resonator")).toHaveLength(10);
  });

  it("hits the nearest visible tool and exposes stronger tool power", () => {
    const tools = layoutYardTools(levels({ resonator: 1 })), shovel = tools.find((tool) => tool.kind === "resonator")!;
    expect(hitTestYardTool(tools, { x: shovel.x, y: shovel.y }, 1)?.id).toBe(shovel.id);
    expect(hitTestYardTool(tools, { x: .99, y: .01 }, 1)).toBeNull();
    expect(shovel.power).toBeGreaterThan(tools[0].power);
    expect(toolName(shovel.kind)).toBe("短柄铲");
  });

  it("allows digging only through an owned physical tool", () => {
    const tools = layoutYardTools(levels({ resonator: 1 })), spoon = tools[0], shovel = tools[1];
    expect(resolveDigTarget(tools)).toEqual({ x: spoon.x, y: spoon.y });
    expect(resolveDigTarget(tools, { x: shovel.x, y: shovel.y }, 1)).toEqual({ x: shovel.x, y: shovel.y });
    expect(resolveDigTarget(tools, { x: .99, y: .01 }, 1)).toBeUndefined();
  });

  it("moves a used tool to deterministic, bounded and visibly different landing points", () => {
    const tool = layoutYardTools(levels())[0], signatures = new Set<string>();
    for (let jump = 1; jump <= 12; jump += 1) {
      const point = nextToolJumpPoint(tool, jump);
      expect(point.x).toBeGreaterThanOrEqual(.1); expect(point.x).toBeLessThanOrEqual(.9);
      expect(point.y).toBeGreaterThanOrEqual(.14); expect(point.y).toBeLessThanOrEqual(.86);
      expect(Math.hypot(point.x - tool.x, point.y - tool.y)).toBeGreaterThan(.16);
      expect(nextToolJumpPoint(tool, jump)).toEqual(point); signatures.add(`${point.x}:${point.y}`);
    }
    expect(signatures.size).toBeGreaterThan(8);
  });

  it("knocks a tool away from the pointer contact instead of choosing an unrelated arc", () => {
    const tool = { ...layoutYardTools(levels())[0], x: .5, y: .5 };
    const fromLeft = nextToolJumpPoint(tool, 1, { x: .46, y: .5 }), fromAbove = nextToolJumpPoint(tool, 1, { x: .5, y: .46 });
    expect(fromLeft.x).toBeGreaterThan(tool.x);
    expect(fromAbove.y).toBeGreaterThan(tool.y);
  });

  it("sends the spoon farther over successive landings without enlarging heavy-tool travel", () => {
    for (const kind of ["striker", "extractor"] as const) {
      let tool = { ...layoutYardTools(levels())[0], kind };
      for (let jump = 1; jump <= 200; jump += 1) {
        const point = nextToolJumpPoint(tool, jump), distance = Math.hypot(point.x - tool.x, point.y - tool.y);
        expect(distance).toBeGreaterThanOrEqual(kind === "striker" ? .2899 : .1899);
        expect(distance).toBeLessThanOrEqual(kind === "striker" ? .3901 : .2701);
        expect(point.x).toBeGreaterThanOrEqual(.1); expect(point.x).toBeLessThanOrEqual(.9);
        expect(point.y).toBeGreaterThanOrEqual(.14); expect(point.y).toBeLessThanOrEqual(.86);
        tool = { ...tool, ...point };
      }
    }
  });

  it("interpolates a jump from the old location to the new landing point", () => {
    const from = { x: .2, y: .3 }, to = { x: .8, y: .7 };
    expect(interpolateToolJump(from, to, 0)).toEqual(from);
    expect(interpolateToolJump(from, to, 1)).toEqual(to);
    expect(interpolateToolJump(from, to, .08)).toEqual(from);
    expect(interpolateToolJump(from, to, .76)).toEqual(to);
    const middle = interpolateToolJump(from, to, .42);
    expect(middle.x).toBeGreaterThan(from.x); expect(middle.x).toBeLessThan(to.x);
    expect(middle.y).toBeGreaterThan(from.y); expect(middle.y).toBeLessThan(to.y);
  });

  it("routes a worker to the nearest tool other than the one it just used", () => {
    const tools = layoutYardTools(levels({ striker: 2, resonator: 1 }));
    const from = { x: tools[0].x, y: tools[0].y }, expected = [...tools.slice(1)].sort((left, right) => Math.hypot(left.x - from.x, left.y - from.y) - Math.hypot(right.x - from.x, right.y - from.y))[0];
    expect(chooseNearestOtherTool(tools, from, tools[0].id)?.id).toBe(expected.id);
  });

  it("falls back to the only tool when no alternative exists", () => {
    const tools = layoutYardTools(levels());
    expect(chooseNearestOtherTool(tools, tools[0], tools[0].id)?.id).toBe(tools[0].id);
    expect(chooseNearestOtherTool([], { x: .5, y: .5 })).toBeNull();
  });
});
