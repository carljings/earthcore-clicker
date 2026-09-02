import { describe, expect, it } from "vitest";
import { groundTileMaterial } from "./scene";

describe("progressive ground grid", () => {
  it("keeps a continuous grass field before the central dig patch opens", () => {
    expect(groundTileMaterial(0, 0, 12)).toBe("grass");
    expect(groundTileMaterial(.25, 0, 12)).toBe("dirt");
    expect(groundTileMaterial(.25, 4, 12)).toBe("grass");
  });

  it("grows dirt outward and replaces inner cells with brick late in the run", () => {
    expect(groundTileMaterial(.5, 2, 12)).toBe("dirt");
    expect(groundTileMaterial(.5, 9, 12)).toBe("grass");
    expect(groundTileMaterial(.7, 2, 12)).toBe("brick");
    expect(groundTileMaterial(.7, 8, 12)).toBe("dirt");
    expect(groundTileMaterial(1, 11, 12)).toBe("brick");
  });
});
