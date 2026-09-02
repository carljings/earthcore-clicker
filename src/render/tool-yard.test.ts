import { describe, expect, it } from "vitest";
import { hitTestYardTool, layoutYardTools, toolName } from "./tool-yard";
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
});
