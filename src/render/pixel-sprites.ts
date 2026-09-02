import type { ToolId } from "../game/types";

export interface PixelRect { x: number; y: number; width: number; height: number; color: string; }

export const PIXEL_COLORS = {
  outline: "#24221f",
  metal: "#b9b8b0",
  metalLight: "#e0ddd1",
  metalDark: "#606763",
  wood: "#9d6136",
  woodLight: "#d18a49",
  orange: "#d97932",
  screen: "#668b7c"
} as const;

const { outline: O, metal: M, metalLight: ML, metalDark: MD, wood: W, woodLight: WL, orange: A, screen: S } = PIXEL_COLORS;
const rect = (x: number, y: number, width: number, height: number, color: string): PixelRect => ({ x, y, width, height, color });

const TOOL_SPRITES: Record<ToolId, readonly PixelRect[]> = {
  striker: [
    rect(-2, -14, 4, 19, O), rect(-1, -13, 2, 18, M), rect(-1, -12, 1, 13, ML),
    rect(-4, 4, 8, 2, O), rect(-6, 6, 12, 6, O), rect(-4, 12, 8, 3, O),
    rect(-4, 6, 8, 5, M), rect(-3, 11, 6, 2, M), rect(-3, 6, 3, 4, ML)
  ],
  resonator: [
    rect(-5, -16, 10, 3, O), rect(-3, -15, 6, 1, WL), rect(-2, -13, 4, 18, O), rect(-1, -12, 2, 17, W), rect(-1, -12, 1, 12, WL),
    rect(-7, 4, 14, 3, O), rect(-6, 7, 12, 7, O), rect(-4, 14, 8, 2, O), rect(-5, 7, 10, 6, M), rect(-3, 13, 6, 1, M), rect(-4, 7, 4, 4, ML)
  ],
  scanner: [
    rect(-2, -10, 4, 24, O), rect(-1, -9, 2, 22, W), rect(0, -8, 1, 16, WL),
    rect(-11, -15, 22, 4, O), rect(-8, -17, 16, 3, O), rect(-9, -14, 18, 2, M), rect(-6, -16, 12, 2, ML),
    rect(-3, 13, 6, 3, O), rect(-1, 13, 2, 2, MD)
  ],
  breaker: [
    rect(-6, -17, 12, 3, O), rect(-4, -16, 8, 1, WL), rect(-2, -14, 4, 19, O), rect(-1, -13, 2, 18, W), rect(0, -12, 1, 13, WL),
    rect(-8, 4, 16, 4, O), rect(-7, 8, 14, 8, O), rect(-5, 16, 10, 2, O), rect(-6, 8, 12, 7, MD), rect(-4, 15, 8, 1, MD), rect(-5, 8, 4, 5, M)
  ],
  capacitor: [
    rect(-2, -15, 4, 27, O), rect(-1, -14, 2, 25, W), rect(0, -13, 1, 18, WL),
    rect(-10, 10, 20, 4, O), rect(-9, 11, 18, 2, M), rect(-10, 13, 3, 7, O), rect(-4, 13, 3, 8, O), rect(3, 13, 3, 8, O), rect(8, 13, 3, 7, O),
    rect(-9, 13, 1, 6, M), rect(-3, 13, 1, 7, M), rect(4, 13, 1, 7, M), rect(9, 13, 1, 6, M)
  ],
  extractor: [
    rect(-9, -12, 18, 18, O), rect(-7, -10, 14, 14, A), rect(-5, -8, 10, 7, MD), rect(-3, -7, 6, 5, S), rect(-2, -7, 4, 2, "#a7cfb5"),
    rect(-3, 6, 6, 8, O), rect(-1, 6, 2, 7, M), rect(-5, 13, 10, 3, O), rect(-3, 16, 6, 3, O), rect(-1, 19, 2, 3, O), rect(-3, 13, 6, 2, ML)
  ]
};

export function getPixelToolSprite(kind: ToolId): readonly PixelRect[] { return TOOL_SPRITES[kind]; }

export function drawPixelSprite(ctx: CanvasRenderingContext2D, sprite: readonly PixelRect[], scale = 2.25): void {
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.scale(scale, scale);
  for (const pixel of sprite) { ctx.fillStyle = pixel.color; ctx.fillRect(pixel.x, pixel.y, pixel.width, pixel.height); }
  ctx.restore();
}
