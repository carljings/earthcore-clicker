import { describe, expect, it } from "vitest";
import { createInitialState } from "../game/state";
import { crewHandGesture, toolHandlePoint, toolPaintOrder, toolVisualPose, yardPresentationScale } from "./scene";
import { layoutYardTools } from "./tool-yard";

describe("crowded mobile field presentation", () => {
  it("scales the occupied phone field by its available area while keeping sparse scenes and desktop unchanged", () => {
    const state = createInitialState(0);
    expect(yardPresentationScale(320, 480, 1, state.workers)).toBe(1);
    Object.assign(state.workers, { crawler: 3, badger: 2, sporeling: 4, golem: 2, rootkeeper: 2, hauler: 2, surveyor: 1, engineer: 1, archivist: 1 });
    const narrow = yardPresentationScale(320, 480, 14, state.workers), phone = yardPresentationScale(390, 590, 14, state.workers);
    expect(narrow).toBeCloseTo(.62); expect(phone).toBeGreaterThan(narrow); expect(phone).toBeLessThan(.8);
    expect(yardPresentationScale(390, 480, 14, state.workers)).toBeLessThan(phone);
    expect(yardPresentationScale(1_000, 700, 49, state.workers)).toBe(1);
  });

  it("uses the same scaled, rotated tool handle for the gripping hand without moving the tool's flight", () => {
    const state = createInitialState(0); Object.assign(state.tools, { resonator: 1, scanner: 1, breaker: 1, capacitor: 1, extractor: 1 });
    for (const tool of layoutYardTools(state.tools)) for (const progress of [undefined, .06, .3, .43, .8]) {
      const draw = { hovered: false, manualProgress: progress, workerStrike: .5, drop: .1, reduced: false, crowdScale: .94, fieldScale: 1 };
      const desktop = toolVisualPose(tool, { x: 0, y: 0, w: 390, h: 590 }, draw), mobile = toolVisualPose(tool, { x: 0, y: 0, w: 390, h: 590 }, { ...draw, fieldScale: .62 });
      expect(mobile.x).toBe(desktop.x); expect(mobile.y).toBe(desktop.y); expect(mobile.rotation).toBe(desktop.rotation); expect(mobile.scale).toBeCloseTo(desktop.scale * .62);
      const fullGrip = toolHandlePoint(desktop, tool.kind), grip = toolHandlePoint(mobile, tool.kind);
      expect(grip.x - mobile.x).toBeCloseTo((fullGrip.x - desktop.x) * .62); expect(grip.y - mobile.y).toBeCloseTo((fullGrip.y - desktop.y) * .62);
      expect(crewHandGesture({ x: mobile.x - 10, y: mobile.y - 8 }, grip, .3)).toEqual({ hand: grip, gripping: true });
    }
  });

  it("paints hovered and current manual tools above the depth-sorted crowd without changing the tool list", () => {
    const tools = layoutYardTools({ striker: 3, resonator: 1, scanner: 0, breaker: 0, capacitor: 0, extractor: 0 }), initial = [...tools];
    const ordered = toolPaintOrder(tools, tools[2].id, tools[0].id);
    expect(ordered.at(-1)?.id).toBe(tools[0].id); expect(ordered.at(-2)?.id).toBe(tools[2].id);
    expect(ordered.slice(0, -2).map(tool => tool.y)).toEqual(ordered.slice(0, -2).map(tool => tool.y).sort((a, b) => a - b));
    expect(tools).toEqual(initial); expect(new Set(ordered.map(tool => tool.id)).size).toBe(tools.length);
  });
});
