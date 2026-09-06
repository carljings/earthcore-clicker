import { describe, expect, it } from "vitest";
import { DigIncomeMeter } from "./dig-income";

describe("observed digging income", () => {
  it("averages actual receipts over real seconds and expires them after five seconds", () => {
    const meter = new DigIncomeMeter(0);
    for (let second = 1; second <= 5; second += 1) meter.record(3, second * 1000);
    expect(meter.perSecond(5000)).toBe(3);
    expect(meter.perSecond(7000)).toBe(1.8);
    expect(meter.perSecond(10000)).toBe(0);
  });

  it("never counts spending or invents income from a speed toggle", () => {
    const meter = new DigIncomeMeter(0);
    meter.record(2, 100); meter.record(-100, 200); meter.record(0, 200); meter.record(Number.NaN, 200);
    expect(meter.perSecond(200)).toBe(2);
    expect(meter.perSecond(2000)).toBe(1);
  });
});
