import { describe, expect, it } from "vitest";
import { musicStepAt } from "./audio";

describe("procedural background music", () => {
  it("loops a calm sixteen-step phrase deterministically", () => {
    expect(musicStepAt(0)).toEqual(musicStepAt(16));
    expect(musicStepAt(5)).toEqual(musicStepAt(21));
  });

  it("keeps the melody and bass inside a quiet playable range", () => {
    const steps = Array.from({ length: 16 }, (_, index) => musicStepAt(index));
    expect(steps.some((step) => step.melody === null)).toBe(true);
    for (const step of steps) {
      if (step.melody !== null) { expect(step.melody).toBeGreaterThan(180); expect(step.melody).toBeLessThan(700); }
      if (step.bass !== null) { expect(step.bass).toBeGreaterThan(50); expect(step.bass).toBeLessThan(180); }
    }
  });
});
