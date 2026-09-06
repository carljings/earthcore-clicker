export class DigIncomeMeter {
  private readonly samples: Array<{ at: number; amount: number }> = [];
  constructor(private readonly startedAt = performance.now()) {}

  record(amount: number, now = performance.now()): void {
    if (Number.isFinite(amount) && amount > 0) this.samples.push({ at: now, amount });
    this.trim(now);
  }

  perSecond(now = performance.now()): number {
    this.trim(now);
    const seconds = Math.max(1, Math.min(5, (now - this.startedAt) / 1000));
    return this.samples.reduce((total, sample) => total + sample.amount, 0) / seconds;
  }

  private trim(now: number): void {
    while (this.samples.length && this.samples[0].at <= now - 5000) this.samples.shift();
  }
}
