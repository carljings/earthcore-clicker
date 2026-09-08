import { afterEach, describe, expect, it, vi } from "vitest";
import { SKILL_ZOOM_MAX, SKILL_ZOOM_MIN, clampSkillMapView, clampSkillZoom, createSkillMapController, fitSkillMap, zoomSkillMapAt } from "./skill-map";

describe("zoomable skill canvas geometry", () => {
  it("bounds zoom to a useful overview and detail range", () => {
    expect(clampSkillZoom(.01)).toBe(SKILL_ZOOM_MIN);
    expect(clampSkillZoom(9)).toBe(SKILL_ZOOM_MAX);
    expect(clampSkillZoom(.8)).toBe(.8);
  });

  it("keeps the world point under the pointer fixed while zooming", () => {
    const view = { x: -240, y: -120, scale: .7 }, anchor = { x: 420, y: 260 };
    const worldBefore = { x: (anchor.x - view.x) / view.scale, y: (anchor.y - view.y) / view.scale };
    const zoomed = zoomSkillMapAt(view, 1.2, anchor);
    expect((anchor.x - zoomed.x) / zoomed.scale).toBeCloseTo(worldBefore.x, 8);
    expect((anchor.y - zoomed.y) / zoomed.scale).toBeCloseTo(worldBefore.y, 8);
  });

  it("fits and clamps a large world without letting it disappear", () => {
    const viewport = { width: 1200, height: 650 }, world = { width: 1680, height: 980 };
    const fitted = fitSkillMap(viewport, world);
    expect(fitted.scale).toBeGreaterThanOrEqual(SKILL_ZOOM_MIN);
    expect(fitted.scale).toBeLessThanOrEqual(1);
    const clamped = clampSkillMapView({ x: -99_000, y: 99_000, scale: .8 }, viewport, world);
    expect(clamped.x).toBeGreaterThan(-world.width * clamped.scale);
    expect(clamped.y).toBeLessThan(viewport.height);
    const mobileFit = fitSkillMap({ width: 360, height: 492 }, world);
    expect(world.width * mobileFit.scale).toBeLessThanOrEqual(360 - 112);
  });
});

function controllerHarness() {
  const frames: FrameRequestCallback[] = [], listeners = new Map<string, (event: unknown) => void>(), clicks = new Map<string, () => void>();
  let observeMutation: () => void = () => {};
  const nodes = [{ dataset: { skillState: "ready" }, style: { left: "400px", top: "500px" } }];
  const style = { transform: "", setProperty: vi.fn() }, canvas = { style, scrollWidth: 3000, scrollHeight: 3000, querySelectorAll: () => nodes };
  const viewport = {
    clientWidth: 800, clientHeight: 500, scrollLeft: 0, scrollTop: 0,
    addEventListener: (type: string, callback: (event: unknown) => void) => listeners.set(type, callback),
    focus: vi.fn(), classList: { add: vi.fn(), remove: vi.fn() }, setPointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0 })
  };
  const controls = new Map(["zoom-in", "zoom-out", "fit", "locate"].map((name) => [`[data-skill-${name}]`, { addEventListener: (_type: string, callback: () => void) => clicks.set(name, callback) }]));
  const root = { querySelector: (selector: string) => selector === ".skill-map-viewport" ? viewport : selector === ".skill-map-canvas" ? canvas : selector === "[data-skill-zoom]" ? {} : controls.get(selector) };
  vi.stubGlobal("window", { requestAnimationFrame: (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; } });
  vi.stubGlobal("ResizeObserver", class { observe() {} });
  vi.stubGlobal("MutationObserver", class { constructor(callback: () => void) { observeMutation = callback; } observe() {} });
  const controller = createSkillMapController(root as unknown as HTMLElement);
  return {
    controller, style,
    flush: () => { for (const frame of frames.splice(0)) frame(0); },
    reveal: () => { nodes.push({ dataset: { skillState: "ready" }, style: { left: "2000px", top: "1500px" } }); observeMutation(); },
    interact: (action: "zoom" | "pan") => {
      if (action === "zoom") clicks.get("zoom-in")!();
      else {
        listeners.get("pointerdown")!({ button: 0, pointerId: 1, clientX: 100, clientY: 100, target: { closest: () => null }, preventDefault: vi.fn() });
        listeners.get("pointermove")!({ pointerId: 1, clientX: 50, clientY: 60 });
      }
    }
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("skill map preserves input across queued automatic positioning", () => {
  it("still positions the initial and newly revealed frontier until the user moves it", () => {
    const harness = controllerHarness(); harness.controller.activate(); harness.flush();
    expect(harness.style.transform).toContain("scale(0.86)");
    const initial = harness.style.transform; harness.reveal(); harness.flush();
    expect(harness.style.transform).not.toBe(initial); expect(harness.style.transform).toContain("scale(0.58)");
  });

  it.each(["zoom", "pan"] as const)("does not overwrite %s with an already queued node-reveal update", (action) => {
    const harness = controllerHarness(); harness.controller.activate(); harness.flush(); harness.reveal();
    harness.interact(action); const chosen = harness.style.transform; harness.flush();
    expect(harness.style.transform).toBe(chosen);
  });

  it.each(["zoom", "pan"] as const)("preserves %s performed before the activation frame", (action) => {
    const harness = controllerHarness(); harness.controller.activate(); harness.interact(action);
    const chosen = harness.style.transform; harness.flush();
    expect(harness.style.transform).toBe(chosen);
  });
});
