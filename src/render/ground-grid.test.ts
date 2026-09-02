import { describe, expect, it } from "vitest";
import { groundTileMaterial } from "./scene";

describe("progressive ground grid", () => {
  it("turns square tiles from grass to dirt across the surface layer", () => {
    expect(groundTileMaterial(0, 0, 0, 12)).toBe("grass");
    expect(groundTileMaterial(0, .5, 4, 12)).toBe("dirt");
    expect(groundTileMaterial(0, .5, 8, 12)).toBe("grass");
    expect(groundTileMaterial(0, 1, 11, 12)).toBe("dirt");
  });

  it("keeps middle layers earthy and reveals brick tiles near the end", () => {
    expect(groundTileMaterial(2, .8, 0, 12)).toBe("dirt");
    expect(groundTileMaterial(4, 1, 2, 12)).toBe("brick");
    expect(groundTileMaterial(4, 1, 9, 12)).toBe("dirt");
    expect(groundTileMaterial(6, 0, 11, 12)).toBe("brick");
  });
});
