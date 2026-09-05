import type { DrillPoint, TerrainTile } from "../game/types";

export interface TerrainGridLayout { columns: number; rows: number; cell: number; startX: number; startY: number; }

/** Shade only the deeper side of a material boundary, never a same-material seam. */
export function terrainBoundaryEdges(terrain: readonly TerrainTile[], index: number, columns: number): { top: boolean; right: boolean; bottom: boolean; left: boolean } {
  const stage = terrain[index].stage, column = index % columns;
  const higher = (neighbor: number | null) => (neighbor === null ? 0 : terrain[neighbor]?.stage ?? 0) < stage;
  return { top: higher(index - columns), right: higher(column === columns - 1 ? null : index + 1), bottom: higher(index + columns), left: higher(column === 0 ? null : index - 1) };
}

export function terrainGridLayout(width: number, height: number): TerrainGridLayout {
  const landscape = width >= height, columns = landscape ? 14 : 10, rows = landscape ? 10 : 14, cell = Math.max(1, Math.min((Math.max(1, width) - 16) / columns, (Math.max(1, height) - 16) / rows));
  return { columns, rows, cell, startX: (width - columns * cell) / 2, startY: (height - rows * cell) / 2 };
}

export function terrainTileIndexAtPoint(point: DrillPoint, width: number, height: number): number {
  const layout = terrainGridLayout(width, height), x = point.x * width, y = point.y * height, column = Math.max(0, Math.min(layout.columns - 1, Math.floor((x - layout.startX) / layout.cell))), row = Math.max(0, Math.min(layout.rows - 1, Math.floor((y - layout.startY) / layout.cell)));
  return row * layout.columns + column;
}

export function terrainTileCenter(index: number, width: number, height: number): DrillPoint {
  const layout = terrainGridLayout(width, height), safe = Math.max(0, Math.min(layout.columns * layout.rows - 1, Math.floor(index))), column = safe % layout.columns, row = Math.floor(safe / layout.columns);
  return { x: (layout.startX + (column + .5) * layout.cell) / width, y: (layout.startY + (row + .5) * layout.cell) / height };
}

/** Keep the authored bounce unless it would land in an empty hole; edge cells remain reachable. */
export function diggableToolLanding(proposed: DrillPoint, terrain: readonly TerrainTile[], width: number, height: number): DrillPoint {
  if (terrain[terrainTileIndexAtPoint(proposed, width, height)]?.stage !== 4) return proposed;
  let nearest = proposed, distance = Number.POSITIVE_INFINITY;
  for (const [index, tile] of terrain.entries()) {
    if (tile.stage === 4) continue;
    const center = terrainTileCenter(index, width, height), next = Math.hypot((center.x - proposed.x) * width, (center.y - proposed.y) * height);
    if (next < distance) { nearest = center; distance = next; }
  }
  return nearest;
}
