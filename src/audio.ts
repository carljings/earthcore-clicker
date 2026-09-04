const MELODY_MIDI: Array<number | null> = [64, 67, 69, 67, 62, 64, 67, null, 60, 64, 67, 69, 67, 64, 62, null];
const BASS_MIDI: Array<number | null> = [40, null, null, null, 36, null, null, null, 33, null, null, null, 35, null, null, null];
const midiFrequency = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

export function musicStepAt(step: number): { melody: number | null; bass: number | null } {
  const index = ((Math.floor(step) % 16) + 16) % 16, melody = MELODY_MIDI[index], bass = BASS_MIDI[index];
  return { melody: melody === null ? null : midiFrequency(melody), bass: bass === null ? null : midiFrequency(bass) };
}

export class AudioEngine {
  private context: AudioContext | null = null;
  private enabled = true;
  private musicEnabled = true;
  private pageVisible = true;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextMusicTime = 0;
  private lastSaleTime = -1;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) { this.stopMusic(); this.context?.suspend().catch(() => undefined); }
    else if (this.context) void this.context.resume().then(() => this.ensureMusic()).catch(() => undefined);
  }

  setMusicEnabled(enabled: boolean): void { this.musicEnabled = enabled; if (!enabled) this.stopMusic(); else this.ensureMusic(); }
  setPageVisible(visible: boolean): void { this.pageVisible = visible; if (!visible) this.stopMusic(); else this.ensureMusic(); }

  unlock(): void {
    if (!this.enabled) return;
    try { this.context ??= new AudioContext(); if (this.context.state === "suspended") void this.context.resume().then(() => this.ensureMusic()); else this.ensureMusic(); }
    catch { this.context = null; }
  }

  hit(layer = 0, precision = false, combo = 0): void { this.unlock(); const base = 82 - Math.min(6, layer) * 6, heat = 1 + Math.min(25, Math.max(0, combo)) * .012; this.tone((precision ? base * 2.2 : base) * heat, (precision ? base * 3.4 : base * .65) * heat, precision ? .09 : .045, precision ? "triangle" : "square"); }
  block(): void { this.tone(115, 48, .13, "sawtooth"); this.tone(62, 42, .17, "square", .04); }
  treasure(): void { this.tone(520, 880, .18, "sine"); }
  purchase(): void { this.unlock(); this.tone(260, 410, .11, "triangle"); }
  sell(quantity = 1): void {
    if (!Number.isFinite(quantity) || quantity <= 0 || !this.enabled || !this.pageVisible) return;
    this.unlock(); if (!this.context || this.context.currentTime - this.lastSaleTime < .09) return;
    this.lastSaleTime = this.context.currentTime;
    const notes = quantity > 1 ? [523.25, 659.25, 783.99, 1046.5] : [739.99, 1108.73];
    this.tone(170, 85, .07, "triangle", 0, .018);
    notes.forEach((frequency, index) => this.tone(frequency, frequency * 1.008, index === notes.length - 1 ? .2 : .12, "sine", index === notes.length - 1 ? quantity > 1 ? 1.8 : 1.4 : index * .065, .032));
  }
  cache(): void { this.unlock(); this.tone(180, 680, .25, "sawtooth"); }
  calibration(score: number): void { this.unlock(); const accuracy = Math.max(0, Math.min(1, score)); this.tone(240 + accuracy * 360, 320 + accuracy * 760, .28, accuracy > .8 ? "sine" : "triangle"); }
  descend(): void { this.unlock(); this.tone(150, 48, .35, "triangle"); }

  private tone(from: number, to: number, duration: number, type: OscillatorType, delay = 0, volume = .055): void {
    if (!this.enabled || !this.context) return;
    const now = this.context.currentTime + delay, oscillator = this.context.createOscillator(), gain = this.context.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(from, now); oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + duration);
    gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(volume, now + .01); gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    oscillator.connect(gain); gain.connect(this.context.destination); oscillator.start(now); oscillator.stop(now + duration + .02);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  private ensureMusic(): void {
    if (!this.enabled || !this.musicEnabled || !this.pageVisible || !this.context || this.context.state !== "running" || this.musicTimer !== null) return;
    this.nextMusicTime = Math.max(this.context.currentTime + .05, this.nextMusicTime); this.scheduleMusic();
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 120);
  }

  private stopMusic(): void { if (this.musicTimer !== null) window.clearInterval(this.musicTimer); this.musicTimer = null; this.nextMusicTime = 0; }

  private scheduleMusic(): void {
    const context = this.context; if (!context || context.state !== "running" || !this.enabled || !this.musicEnabled || !this.pageVisible) return;
    const stepSeconds = 60 / 84 / 2;
    while (this.nextMusicTime < context.currentTime + .48) {
      const note = musicStepAt(this.musicStep);
      if (note.melody !== null) this.musicTone(note.melody, this.nextMusicTime, stepSeconds * .72, "triangle", .009);
      if (note.bass !== null) this.musicTone(note.bass, this.nextMusicTime, stepSeconds * 3.2, "sine", .006);
      if (this.musicStep % 8 === 0) this.musicTone(midiFrequency(this.musicStep % 16 === 0 ? 52 : 55), this.nextMusicTime, stepSeconds * 6.5, "sine", .0025);
      this.musicStep += 1; this.nextMusicTime += stepSeconds;
    }
  }

  private musicTone(frequency: number, at: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.context) return;
    const oscillator = this.context.createOscillator(), gain = this.context.createGain(); oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, at);
    gain.gain.setValueAtTime(.0001, at); gain.gain.exponentialRampToValueAtTime(volume, at + .04); gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    oscillator.connect(gain); gain.connect(this.context.destination); oscillator.start(at); oscillator.stop(at + duration + .03);
  }
}
