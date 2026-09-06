import { describe, expect, it } from "vitest";
import { LAYERS } from "../game/content";
import { createInitialState } from "../game/state";
import type { DrillPoint } from "../game/types";
import { DrillScene, hitTestCache } from "./scene";

describe("visible cache target", () => {
  it.each([[320, 480], [390, 590], [1_000, 700], [599.5, 359.25]])("covers the sprite, bob and count at %s × %s CSS pixels", (width, height) => {
    const point = (dx: number, dy: number): DrillPoint => ({ x: (width * .68 + dx) / width, y: (height * .24 + dy) / height });
    expect(hitTestCache({ x: .68, y: .24 }, width, height, 3)).toBe(true);
    // Original sprite: x=-28..28, y=-12..22, with a ±2px bob; count baseline y=34.
    for (const dx of [-28, 28]) for (const dy of [-14, 24]) expect(hitTestCache(point(dx, dy), width, height, 3)).toBe(true);
    for (const dy of [23, 34, 38]) expect(hitTestCache(point(0, dy), width, height, 3)).toBe(true);
    // A 44×44px touch square fits within the target including the lower count area.
    for (const dx of [-22, 22]) for (const dy of [-11, 33]) expect(hitTestCache(point(dx, dy), width, height, 3)).toBe(true);
    for (const [dx, dy] of [[-32, 0], [32, 0], [0, -18], [0, 40]]) expect(hitTestCache(point(dx, dy), width, height, 3)).toBe(true);
    for (const [dx, dy] of [[-32.01, 0], [32.01, 0], [0, -18.01], [0, 40.01]]) expect(hitTestCache(point(dx, dy), width, height, 3)).toBe(false);
  });

  it("includes a wide count without expanding the normal chest target", () => {
    const width = 1_000, height = 700, labelEdge = { x: .68 + 48 / width, y: .24 + 32 / height };
    expect(hitTestCache(labelEdge, width, height, 123_456_789_012)).toBe(true);
    expect(hitTestCache(labelEdge, width, height, 3)).toBe(false);
  });

  it("rejects absent caches, keyboard input, the completed game and points outside the canvas", () => {
    const center = { x: .68, y: .24 };
    expect(hitTestCache(center, 390, 590)).toBe(false);
    for (const count of [0, -1, Number.NaN]) expect(hitTestCache(center, 390, 590, count)).toBe(false);
    expect(hitTestCache(undefined, 390, 590, 1)).toBe(false);
    expect(hitTestCache(center, 390, 590, 1, true)).toBe(false);
    for (const point of [{ x: -1, y: .24 }, { x: .68, y: 2 }, { x: Number.NaN, y: .24 }, { x: .68, y: Number.POSITIVE_INFINITY }]) expect(hitTestCache(point, 390, 590, 1)).toBe(false);
  });

  it.each([[0, 590], [390, 0], [-1, 590], [390, -1], [Number.NaN, 590], [390, Number.POSITIVE_INFINITY]])("rejects unavailable canvas dimensions %s × %s", (width, height) => {
    expect(hitTestCache({ x: .68, y: .24 }, width, height, 1)).toBe(false);
  });

  it("uses current rendered dimensions and state without spending a cache or touching progress", () => {
    const state = createInitialState(0), bounds = { width: 390.5, height: 590.5 };
    const canvas = { getContext: () => ({}), getBoundingClientRect: () => bounds } as unknown as HTMLCanvasElement;
    const scene = new DrillScene(canvas, state), center = { x: .68, y: .24 };
    expect(scene.isCacheTarget()).toBe(false); expect(scene.isCacheTarget(center)).toBe(false);
    state.sealedCaches = 2; const before = JSON.stringify(state);
    expect(scene.isCacheTarget(center)).toBe(true); expect(JSON.stringify(state)).toBe(before);
    scene.setReducedMotion(true); expect(scene.isCacheTarget(center)).toBe(true);
    bounds.width = 0; expect(scene.isCacheTarget(center)).toBe(false); bounds.width = 1_000;
    expect(scene.isCacheTarget({ x: .68 + 32 / bounds.width, y: .24 })).toBe(true);
    scene.setState({ ...state, layerIndex: LAYERS.length }); expect(scene.isCacheTarget(center)).toBe(false);
    scene.setState({ ...state, sealedCaches: 0 }); expect(scene.isCacheTarget(center)).toBe(false);
  });
});
