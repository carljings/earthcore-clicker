import { describe, expect, it } from "vitest";
import { visibleBadgerCount } from "./scene";

describe("animal helper visibility", () => {
  it("shows no rock badger before hiring and caps only the rendered crowd", () => {
    expect(visibleBadgerCount(0)).toBe(0);
    expect(visibleBadgerCount(1)).toBe(1);
    expect(visibleBadgerCount(99)).toBe(6);
    expect(visibleBadgerCount(Number.NaN)).toBe(0);
  });
});
