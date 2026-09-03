import { describe, expect, it } from "vitest";
import { TERRAIN_TILE_COUNT } from "../game/terrain";
import { terrainGridLayout, terrainTileCenter, terrainTileIndexAtPoint } from "./terrain-grid";

describe("fixed per-tile terrain layout", () => {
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
});
