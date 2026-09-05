import { describe, expect, it } from "vitest";
import { synthesizeDigImpact } from "./dig-sound";

describe("tactile digging samples", () => {
  it("keeps repeated tool impacts short, finite and safely below clipping", () => {
    for (const rate of [44_100, 48_000]) for (const material of [0, 1, 2, 3]) for (const broken of [false, true]) {
      const samples = synthesizeDigImpact(rate, material, 0, broken);
      const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
      expect(samples.length / rate).toBeLessThanOrEqual(.24);
      expect(peak).toBeGreaterThan(.1); expect(peak).toBeLessThan(.6);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(samples[0]).toBeCloseTo(0, 10); expect(samples.at(-1)).toBeCloseTo(0, 10);
    }
  });
  it("varies grit across hits and materials without changing the sample duration", () => {
    const first = synthesizeDigImpact(48_000, 0, 0), second = synthesizeDigImpact(48_000, 0, 1), stone = synthesizeDigImpact(48_000, 3, 0);
    expect(first).toEqual(synthesizeDigImpact(48_000, 0, 0));
    expect(second.length).toBe(first.length); expect(stone.length).toBe(first.length);
    expect(second).not.toEqual(first); expect(stone).not.toEqual(first);
    const energy = (signal: Float32Array) => signal.reduce((sum, sample) => sum + sample * sample, 0);
    expect(energy(second) / energy(first)).toBeGreaterThan(.7); expect(energy(second) / energy(first)).toBeLessThan(1.3);
  });
});
