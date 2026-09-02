import { describe, expect, it } from "vitest";
import type { ToolId } from "../game/types";
import { PIXEL_COLORS, getPixelToolSprite } from "./pixel-sprites";

const TOOL_IDS: ToolId[] = ["striker", "resonator", "scanner", "breaker", "capacitor", "extractor"];

describe("pixel tool sprites", () => {
  it("defines six distinct integer-grid sprites with a shared dark outline", () => {
    const signatures = new Set<string>();
    for (const id of TOOL_IDS) {
      const sprite = getPixelToolSprite(id);
      expect(sprite.length).toBeGreaterThan(6);
      expect(sprite.some((rect) => rect.color === PIXEL_COLORS.outline)).toBe(true);
      for (const rect of sprite) {
        expect([rect.x, rect.y, rect.width, rect.height].every(Number.isInteger)).toBe(true);
        expect(rect.width).toBeGreaterThan(0);
        expect(rect.height).toBeGreaterThan(0);
      }
      signatures.add(JSON.stringify(sprite));
    }
    expect(signatures.size).toBe(TOOL_IDS.length);
  });
});
