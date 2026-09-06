import { describe, expect, it } from "vitest";
import { GAME_SPEEDS, GAME_STEP_SECONDS, GameClock, normalizeGameSpeed, scaleGameDelta, type GameSpeed } from "./speed";

describe("game speed settings", () => {
  it("offers only the supported time scales", () => {
    expect(GAME_SPEEDS).toEqual([1, 2, 4]);
  });

  it("restores a supported stored speed", () => {
    expect(normalizeGameSpeed("2")).toBe(2);
    expect(normalizeGameSpeed(4)).toBe(4);
  });

  it("falls back to normal speed for missing or invalid values", () => {
    expect(normalizeGameSpeed(null)).toBe(1);
    expect(normalizeGameSpeed("8")).toBe(1);
    expect(normalizeGameSpeed(Number.NaN)).toBe(1);
  });

  it("scales world time while keeping stalled frames bounded", () => {
    expect(scaleGameDelta(.25, 1)).toBe(.25);
    expect(scaleGameDelta(.25, 2)).toBe(.5);
    expect(scaleGameDelta(.25, 4)).toBe(1);
    expect(scaleGameDelta(.8, 4)).toBe(1);
  });
});

describe("fixed-step game clock", () => {
  it.each([15, 30, 60, 120, 144].flatMap((fps) => ([1, 4] as const).map((speed) => [fps, speed] as const)))("conserves two seconds at %i fps and ×%i", (fps, speed) => {
    const clock = new GameClock();
    let steps = 0, gameSeconds = 0, realSeconds = 0;
    for (let frame = 0; frame < fps * 2; frame += 1) clock.advance(1 / fps, speed, (gameDelta, realDelta) => {
      expect(gameDelta).toBeCloseTo(1 / 60, 12);
      expect(realDelta).toBeCloseTo(gameDelta / speed, 12);
      steps += 1; gameSeconds += gameDelta; realSeconds += realDelta;
    });
    expect(GAME_STEP_SECONDS).toBe(1 / 60);
    expect(steps).toBe(120 * speed);
    expect(gameSeconds).toBeCloseTo(2 * speed, 10);
    expect(realSeconds).toBeCloseTo(2, 10);
  });

  it("preserves pending game and real time when the speed changes", () => {
    const clock = new GameClock(), steps: Array<[number, number]> = [];
    const record = (gameSeconds: number, realSeconds: number) => steps.push([gameSeconds, realSeconds]);
    clock.advance(GAME_STEP_SECONDS * .75, 1, record);
    expect(steps).toHaveLength(0);
    clock.advance(GAME_STEP_SECONDS * .125, 4, record);
    expect(steps).toHaveLength(1);
    clock.advance(GAME_STEP_SECONDS * .75, 1, record);
    expect(steps).toHaveLength(2);
    expect(steps.reduce((sum, [seconds]) => sum + seconds, 0)).toBeCloseTo(GAME_STEP_SECONDS * 2, 12);
    expect(steps.reduce((sum, [, seconds]) => sum + seconds, 0)).toBeCloseTo(GAME_STEP_SECONDS * 1.625, 12);
  });

  it.each<GameSpeed>([1, 4])("caps a stalled frame at 60 steps at ×%i without discarding the existing remainder", (speed) => {
    const clock = new GameClock();
    let steps = 0, gameSeconds = 0;
    const record = (seconds: number) => { steps += 1; gameSeconds += seconds; };
    clock.advance(GAME_STEP_SECONDS / (2 * speed), speed, record);
    expect(steps).toBe(0);
    clock.advance(10, speed, record);
    expect(steps).toBe(60);
    expect(gameSeconds).toBeCloseTo(1, 12);
    clock.advance(GAME_STEP_SECONDS / (2 * speed), speed, record);
    expect(steps).toBe(61);
  });

  it("ignores invalid elapsed time without consuming the pending remainder", () => {
    const clock = new GameClock();
    let steps = 0;
    const record = () => { steps += 1; };
    clock.advance(GAME_STEP_SECONDS / 2, 1, record);
    for (const seconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) clock.advance(seconds, 4, record);
    expect(steps).toBe(0);
    clock.advance(GAME_STEP_SECONDS / 2, 1, record);
    expect(steps).toBe(1);
  });
});
