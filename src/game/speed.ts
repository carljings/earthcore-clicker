export const GAME_SPEEDS = [1, 2, 4] as const;
export type GameSpeed = (typeof GAME_SPEEDS)[number];
export const GAME_STEP_SECONDS = 1 / 60;

export function normalizeGameSpeed(value: unknown): GameSpeed {
  const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return GAME_SPEEDS.includes(numeric as GameSpeed) ? numeric as GameSpeed : 1;
}

export function scaleGameDelta(realSeconds: number, speed: GameSpeed): number {
  if (!Number.isFinite(realSeconds) || realSeconds <= 0) return 0;
  return Math.min(1, realSeconds * speed);
}

export class GameClock {
  private gameSeconds = 0;
  private realSeconds = 0;

  advance(realSeconds: number, speed: GameSpeed, onStep: (gameSeconds: number, realSeconds: number) => void): void {
    const gameSeconds = scaleGameDelta(realSeconds, speed); if (gameSeconds === 0) return;
    this.gameSeconds += gameSeconds; this.realSeconds += realSeconds;
    while (this.gameSeconds + 1e-10 >= GAME_STEP_SECONDS) {
      const realStep = this.realSeconds * Math.min(1, GAME_STEP_SECONDS / this.gameSeconds);
      this.gameSeconds = Math.max(0, this.gameSeconds - GAME_STEP_SECONDS); this.realSeconds = Math.max(0, this.realSeconds - realStep);
      onStep(GAME_STEP_SECONDS, realStep);
    }
  }
}
