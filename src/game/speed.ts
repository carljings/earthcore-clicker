export const GAME_SPEEDS = [1, 2, 4] as const;
export type GameSpeed = (typeof GAME_SPEEDS)[number];

export function normalizeGameSpeed(value: unknown): GameSpeed {
  const numeric = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return GAME_SPEEDS.includes(numeric as GameSpeed) ? numeric as GameSpeed : 1;
}

export function scaleGameDelta(realSeconds: number, speed: GameSpeed): number {
  if (!Number.isFinite(realSeconds) || realSeconds <= 0) return 0;
  return Math.min(1, realSeconds * speed);
}
