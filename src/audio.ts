export class AudioEngine {
  private context: AudioContext | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void { this.enabled = enabled; if (!enabled) this.context?.suspend().catch(() => undefined); else this.context?.resume().catch(() => undefined); }

  unlock(): void {
    if (!this.enabled) return;
    try { this.context ??= new AudioContext(); if (this.context.state === "suspended") void this.context.resume(); }
    catch { this.context = null; }
  }

  hit(layer = 0, precision = false, combo = 0): void { this.unlock(); const base = 82 - Math.min(6, layer) * 6, heat = 1 + Math.min(25, Math.max(0, combo)) * .012; this.tone((precision ? base * 2.2 : base) * heat, (precision ? base * 3.4 : base * .65) * heat, precision ? .09 : .045, precision ? "triangle" : "square"); }
  block(): void { this.tone(115, 48, .13, "sawtooth"); this.tone(62, 42, .17, "square", .04); }
  treasure(): void { this.tone(520, 880, .18, "sine"); }
  purchase(): void { this.unlock(); this.tone(260, 410, .11, "triangle"); }
  sell(): void { this.unlock(); this.tone(430, 720, .15, "sine"); }
  cache(): void { this.unlock(); this.tone(180, 680, .25, "sawtooth"); }
  calibration(score: number): void { this.unlock(); const accuracy = Math.max(0, Math.min(1, score)); this.tone(240 + accuracy * 360, 320 + accuracy * 760, .28, accuracy > .8 ? "sine" : "triangle"); }
  descend(): void { this.unlock(); this.tone(150, 48, .35, "triangle"); }

  private tone(from: number, to: number, duration: number, type: OscillatorType, delay = 0): void {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime + delay, oscillator = this.context.createOscillator(), gain = this.context.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(from, now); oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + duration);
    gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(.055, now + .01); gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    oscillator.connect(gain); gain.connect(this.context.destination); oscillator.start(now); oscillator.stop(now + duration + .02);
  }
}
