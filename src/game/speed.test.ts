import { describe, expect, it } from "vitest";
import { GAME_SPEEDS, normalizeGameSpeed, scaleGameDelta } from "./speed";

describe("game speed settings", () => {
  it("offers only the supported time scales", () => {
    expect(GAME_SPEEDS).toEqual([1, 2, 4]);
  });

  it("restores a supported stored speed", () => {
    expect(normalizeGameSpeed("2")).toBe(2);
    expect(normalizeGameSpeed(4)).toBe(4);
  });

  it("falls back to normal speed for missing or invalid values", () => {
    expect(normalizeGameSpeed(null)).toBe(1);
    expect(normalizeGameSpeed("8")).toBe(1);
    expect(normalizeGameSpeed(Number.NaN)).toBe(1);
  });

  it("scales world time while keeping stalled frames bounded", () => {
    expect(scaleGameDelta(.25, 1)).toBe(.25);
    expect(scaleGameDelta(.25, 2)).toBe(.5);
    expect(scaleGameDelta(.25, 4)).toBe(1);
    expect(scaleGameDelta(.8, 4)).toBe(1);
  });
});
