import { describe, expect, it } from "vitest";
import { terrainMaterial } from "./scene";

describe("per-tile ground materials", () => {
  it("maps each saved excavation stage to one visible material", () => {
    expect(terrainMaterial(0)).toBe("grass"); expect(terrainMaterial(1)).toBe("dirt"); expect(terrainMaterial(2)).toBe("brick"); expect(terrainMaterial(3)).toBe("mantle"); expect(terrainMaterial(4)).toBe("empty");
  });
});
