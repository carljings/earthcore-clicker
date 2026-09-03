import { describe, expect, it } from "vitest";
import { TREASURES } from "./content";
import { TREASURE_ICON_PATTERNS } from "./treasure-icons";

describe("treasure icon patterns", () => {
  it("gives all forty-two treasures one unique 5 by 5 pixel icon", () => {
    const patterns = TREASURES.map((item) => TREASURE_ICON_PATTERNS[item.id]);
    expect(patterns).toHaveLength(42);
    for (const pattern of patterns) {
      expect(pattern).toHaveLength(5);
      expect(pattern.every((row) => row.length === 5 && /^[.#]+$/.test(row))).toBe(true);
    }
    expect(new Set(patterns.map((pattern) => pattern.join(""))).size).toBe(patterns.length);
  });
});
