import { describe, expect, it } from "vitest";
import { terrainImpactPalette, terrainMaterial } from "./scene";

describe("per-tile ground materials", () => {
  it("maps each saved excavation stage to one visible material", () => {
    expect(terrainMaterial(0)).toBe("grass"); expect(terrainMaterial(1)).toBe("dirt"); expect(terrainMaterial(2)).toBe("brick"); expect(terrainMaterial(3)).toBe("mantle"); expect(terrainMaterial(4)).toBe("empty");
  });

  it("uses the current tile material for impact debris instead of the global campaign layer", () => {
    expect(terrainImpactPalette(0)).not.toEqual(terrainImpactPalette(1));
    expect(terrainImpactPalette(1)).not.toEqual(terrainImpactPalette(2));
    expect(terrainImpactPalette(2)).not.toEqual(terrainImpactPalette(3));
    expect(terrainImpactPalette(4).primary).toBe("#efc96d");
  });
});
