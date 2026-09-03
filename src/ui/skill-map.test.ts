import { describe, expect, it } from "vitest";
import { SKILL_ZOOM_MAX, SKILL_ZOOM_MIN, clampSkillMapView, clampSkillZoom, fitSkillMap, zoomSkillMapAt } from "./skill-map";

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
