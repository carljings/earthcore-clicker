import { describe, expect, it, vi } from "vitest";
import { sampleBinomial } from "./random";

function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

describe("batch binomial sampling", () => {
  it("returns deterministic zero and certain outcomes without drawing randomness", () => {
    const random = vi.fn(() => .5);
    expect(sampleBinomial(0, .4, random)).toBe(0);
    expect(sampleBinomial(Number.MAX_SAFE_INTEGER, 0, random)).toBe(0);
    expect(sampleBinomial(Number.MAX_SAFE_INTEGER, 1, random)).toBe(Number.MAX_SAFE_INTEGER);
    expect(random).not.toHaveBeenCalled();
  });

  it("retains the individual probabilities for small batches", () => {
    const random = seededRandom(17), samples = 50000;
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < samples; i += 1) counts[sampleBinomial(4, .25, random)] += 1;
    const expected = [81, 108, 54, 12, 1].map((weight) => weight / 256);
    expected.forEach((probability, successes) => {
      expect(Math.abs(counts[successes] / samples - probability)).toBeLessThan(6 * Math.sqrt(probability * (1 - probability) / samples));
    });
  });

  it("preserves probability masses when batches cross the beta splitting threshold", () => {
    const random = seededRandom(41), samples = 50000, trials = 33, chance = .2;
    const counts = Array<number>(trials + 1).fill(0);
    for (let i = 0; i < samples; i += 1) counts[sampleBinomial(trials, chance, random)] += 1;
    let probability = (1 - chance) ** trials;
    for (let successes = 0; successes <= trials; successes += 1) {
      expect(Math.abs(counts[successes] / samples - probability)).toBeLessThan(6 * Math.sqrt(probability * (1 - probability) / samples) + 1 / samples);
      probability *= (trials - successes) / (successes + 1) * chance / (1 - chance);
    }
  });

  it.each([
    [33, .25],
    [1000, .018],
    [1000, .5],
    [1000, .92],
    [1e9, 1e-9],
    [Number.MAX_SAFE_INTEGER, 1e-16],
    [Number.MAX_SAFE_INTEGER, .5]
  ])("preserves binomial mean and variance for n = %s, p = %s", (trials, probability) => {
    const random = seededRandom(12345), samples = 20000;
    const expectedMean = trials * probability, expectedVariance = expectedMean * (1 - probability);
    let deviation = 0, squaredDeviation = 0;
    for (let i = 0; i < samples; i += 1) {
      const result = sampleBinomial(trials, probability, random);
      expect(Number.isSafeInteger(result) && result >= 0 && result <= trials).toBe(true);
      const difference = result - expectedMean;
      deviation += difference;
      squaredDeviation += difference * difference;
    }
    const meanDeviation = deviation / samples;
    const variance = squaredDeviation / samples - meanDeviation ** 2;
    expect(Math.abs(meanDeviation)).toBeLessThan(6 * Math.sqrt(expectedVariance / samples));
    // Six standard errors, including the fourth moment of asymmetric binomials.
    const varianceError = Math.sqrt((2 * expectedVariance ** 2 + expectedVariance * (1 - 6 * probability * (1 - probability))) / samples);
    expect(Math.abs(variance - expectedVariance)).toBeLessThan(6 * varianceError);
  });

  it("keeps RNG work small even for the largest representable trial count", () => {
    const seeded = seededRandom(986), random = vi.fn(seeded);
    for (const probability of [Number.MIN_VALUE, 1e-16, .018, .5, .92, 1 - Number.EPSILON / 2]) {
      random.mockClear();
      const result = sampleBinomial(Number.MAX_SAFE_INTEGER, probability, random);
      expect(Number.isSafeInteger(result) && result >= 0 && result <= Number.MAX_SAFE_INTEGER).toBe(true);
      expect(random.mock.calls.length).toBeLessThan(1000);
    }
  });

  it("returns finite Number-precision counts for extreme legacy saves beyond the safe integer range", () => {
    const seeded = seededRandom(81), random = vi.fn(seeded), trials = 1e45;
    for (const probability of [Number.MIN_VALUE, .018, .5, .92, 1 - Number.EPSILON / 2]) {
      random.mockClear();
      const result = sampleBinomial(trials, probability, random);
      expect(Number.isFinite(result) && result >= 0 && result <= trials).toBe(true);
      expect(random.mock.calls.length).toBeLessThan(1500);
    }
  });

  it.each([0, 1])("terminates with a constant endpoint random source returning %s", (endpoint) => {
    let calls = 0;
    const random = () => {
      calls += 1;
      if (calls > 1000) throw new Error("Random sampling did not terminate");
      return endpoint;
    };
    const result = sampleBinomial(Number.MAX_SAFE_INTEGER, .23, random);
    expect(Number.isSafeInteger(result) && result >= 0 && result <= Number.MAX_SAFE_INTEGER).toBe(true);
  });
});
