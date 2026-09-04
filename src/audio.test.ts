import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioEngine, musicStepAt } from "./audio";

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

describe("sale audio feedback", () => {
  afterEach(() => vi.unstubAllGlobals());
  function setup() {
    const makeOscillator = () => ({ type: "sine", frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null });
    const oscillators: ReturnType<typeof makeOscillator>[] = [];
    const context = { currentTime: 1, state: "running", destination: {}, resume: vi.fn().mockResolvedValue(undefined), suspend: vi.fn().mockResolvedValue(undefined), createOscillator: () => { const voice = makeOscillator(); oscillators.push(voice); return voice; }, createGain: () => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }) };
    vi.stubGlobal("AudioContext", function () { return context; });
    const engine = new AudioEngine(); engine.setMusicEnabled(false);
    return { engine, context, oscillators };
  }

  it("plays a short coin tick and two-note receipt for a single item", () => {
    const { engine, oscillators } = setup(); engine.sell(1);
    expect(oscillators).toHaveLength(3);
    expect(oscillators.at(-1)!.start).toHaveBeenCalledWith(2.4);
    for (const voice of oscillators) { expect(voice.stop.mock.calls[0][0]).toBeLessThanOrEqual(2.63); voice.onended?.(); expect(voice.disconnect).toHaveBeenCalled(); }
  });

  it("keeps bulk-sale voices bounded and limits overlapping rapid clicks", () => {
    const { engine, context, oscillators } = setup(); engine.sell(100_000);
    expect(oscillators).toHaveLength(5); expect(oscillators.at(-1)!.start).toHaveBeenCalledWith(2.8); engine.sell(1); expect(oscillators).toHaveLength(5);
    context.currentTime += .1; engine.sell(1); expect(oscillators).toHaveLength(8);
  });

  it("does not play for an empty sale, muted sound, or hidden page", () => {
    const { engine, oscillators } = setup(); engine.sell(0); engine.sell(Number.NaN); engine.setEnabled(false); engine.sell(4);
    engine.setEnabled(true); engine.setPageVisible(false); engine.sell(1); expect(oscillators).toHaveLength(0);
  });
});
