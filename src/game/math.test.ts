import { describe, expect, it } from "vitest";
import { LAYERS } from "./content";
import { blockHealth, costAtLevel, formatNumber } from "./math";

describe("game math", () => {
  it("scales costs deterministically", () => {
    expect(costAtLevel(100, 1.5, 0)).toBe(100);
    expect(costAtLevel(100, 1.5, 2)).toBe(225);
  });

  it("makes later rocks tougher", () => {
    expect(blockHealth(LAYERS[0], 4)).toBeGreaterThan(blockHealth(LAYERS[0], 0));
  });

  it("formats resource values readably", () => {
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(1200)).toBe("1.2K");
  });
});
