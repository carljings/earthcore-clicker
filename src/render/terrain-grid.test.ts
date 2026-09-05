import { describe, expect, it } from "vitest";
import { createTerrain, TERRAIN_TILE_COUNT } from "../game/terrain";
import { diggableToolLanding, terrainBoundaryEdges, terrainGridLayout, terrainTileCenter, terrainTileIndexAtPoint } from "./terrain-grid";

describe("fixed per-tile terrain layout", () => {
  it("joins same-material cells and shades each depth boundary only once", () => {
    for (const columns of [10, 14]) {
      const terrain = createTerrain();
      expect(terrainBoundaryEdges(terrain, 0, columns)).toEqual({ top: false, right: false, bottom: false, left: false });
      terrain[columns + 1] = { stage: 4, health: 0 };
      terrain[columns + 2] = { stage: 4, health: 0 };
      expect(terrainBoundaryEdges(terrain, columns + 1, columns)).toEqual({ top: true, right: false, bottom: true, left: true });
      expect(terrainBoundaryEdges(terrain, columns + 2, columns).left).toBe(false);
      expect(terrainBoundaryEdges(terrain, 1, columns).bottom).toBe(false);
      for (const tile of terrain) { tile.stage = 4; tile.health = 0; }
      expect(terrainBoundaryEdges(terrain, columns + 1, columns)).toEqual({ top: false, right: false, bottom: false, left: false });
      expect(terrainBoundaryEdges(terrain, columns, columns).left).toBe(true);
      expect(terrainBoundaryEdges(terrain, columns - 1, columns).right).toBe(true);
    }
  });
  it("uses 14x10 on landscape and 10x14 on portrait", () => {
    expect(terrainGridLayout(1000, 600)).toMatchObject({ columns: 14, rows: 10 });
    expect(terrainGridLayout(390, 600)).toMatchObject({ columns: 10, rows: 14 });
  });

  it("round trips tile centers across both orientations", () => {
    for (const [width, height] of [[1000, 600], [390, 600]]) for (const index of [0, 37, TERRAIN_TILE_COUNT - 1]) {
      const center = terrainTileCenter(index, width, height);
      expect(terrainTileIndexAtPoint(center, width, height)).toBe(index);
    }
  });

  it("clamps points outside the square-cell grid to a valid edge tile", () => {
    expect(terrainTileIndexAtPoint({ x: -1, y: -1 }, 1000, 600)).toBe(0);
    expect(terrainTileIndexAtPoint({ x: 2, y: 2 }, 1000, 600)).toBe(TERRAIN_TILE_COUNT - 1);
  });

  it("can redirect a tool to every last remaining tile, including all edges", () => {
    for (const [width, height] of [[945, 762], [1000, 600], [390, 600]]) for (let remaining = 0; remaining < TERRAIN_TILE_COUNT; remaining += 1) {
      const terrain = createTerrain(); for (const tile of terrain) { tile.stage = 4; tile.health = 0; }
      terrain[remaining] = { stage: 3, health: 1 };
      const landing = diggableToolLanding({ x: .5, y: .5 }, terrain, width, height);
      expect(terrainTileIndexAtPoint(landing, width, height)).toBe(remaining);
    }
  });

  it("preserves the authored bounce while its destination still has soil", () => {
    const proposed = { x: .38, y: .58 };
    expect(diggableToolLanding(proposed, createTerrain(), 945, 762)).toEqual(proposed);
  });
});
