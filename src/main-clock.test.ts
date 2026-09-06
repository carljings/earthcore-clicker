import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TREASURES } from "./game/content";
import { createInitialState } from "./game/state";
import type { GameState } from "./game/types";
import type { GameViewActions } from "./ui/game-view";

const harness = vi.hoisted(() => ({
  state: undefined as GameState | undefined,
  actions: undefined as GameViewActions | undefined,
  manualDrill: vi.fn<typeof import("./game/simulation").manualDrill>(),
  advanceTime: vi.fn<typeof import("./game/simulation").advanceTime>(),
  view: { canvas: {}, openDiscovery: vi.fn(), render: vi.fn(), toast: vi.fn(), animateDirtGain: vi.fn(), animateSale: vi.fn(), celebrate: vi.fn(), recordDigIncome: vi.fn() },
  scene: {
    isCacheTarget: vi.fn(() => false), setState: vi.fn(), setReducedMotion: vi.fn(), setAim: vi.fn(), clearDigTarget: vi.fn(), showDigIncome: vi.fn(),
    advance: vi.fn<(seconds: number) => void>(), draw: vi.fn(),
    getAutoTargets: vi.fn(() => [{ tileIndex: 0, weight: 1, x: .5, y: .5 }]),
    drainAutoContacts: vi.fn(() => []),
    resolveDigTarget: vi.fn(() => ({ x: .5, y: .5 })),
    resolveToolTarget: vi.fn(() => ({ x: .5, y: .5 })),
    hit: vi.fn(() => ({ tileIndex: 0, multiplier: 1, precision: false, depleted: false, point: { x: .5, y: .5 }, tool: "striker", impactDelayMs: 70 }))
  }
}));

vi.mock("./audio", () => ({ AudioEngine: class {
  setEnabled() {} setMusicEnabled() {} setPageVisible() {} unlock() {}
  hit() {} block() {} automaticHit() {} treasure() {} sell() {} descend() {}
} }));
vi.mock("./render/scene", () => ({ DrillScene: class { constructor() { return harness.scene; } } }));
vi.mock("./ui/game-view", () => ({ createGameView: (_root: HTMLElement, actions: GameViewActions) => { harness.actions = actions; return harness.view; } }));
vi.mock("./game/tab-control", () => ({ acquireTabControl: async () => ({ release: vi.fn(), lost: new Promise<void>(() => {}) }) }));
vi.mock("./game/save", async (importOriginal) => ({
  ...await importOriginal<typeof import("./game/save")>(),
  loadGame: () => ({ state: harness.state, offlineSeconds: 0, offlineDirt: 0, offlineTreasures: 0 }), saveGame: vi.fn()
}));
vi.mock("./game/actions", async (importOriginal) => ({ ...await importOriginal<typeof import("./game/actions")>(), unlockBadges: () => [] }));
vi.mock("./game/simulation", async (importOriginal) => ({
  ...await importOriginal<typeof import("./game/simulation")>(), manualDrill: harness.manualDrill, advanceTime: harness.advanceTime
}));

let now = 0, frames: FrameRequestCallback[] = [];

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(0);
  now = 0; frames = []; harness.state = createInitialState(0); harness.actions = undefined;
  harness.scene.isCacheTarget.mockReturnValue(false);
  harness.manualDrill.mockImplementation((state) => { state.dirt += 1; return 1; });
  harness.advanceTime.mockImplementation(() => {});
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
  vi.stubGlobal("localStorage", storage); vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("location", { search: "", origin: "http://localhost", reload: vi.fn() });
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("document", { hidden: false, querySelector: () => ({ addEventListener: vi.fn() }), addEventListener: vi.fn() });
  vi.stubGlobal("window", { setInterval, clearInterval, setTimeout, clearTimeout, addEventListener: vi.fn() });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
});

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

async function startGame(speed: 1 | 4 = 1): Promise<GameViewActions> {
  localStorage.setItem("earthcore-clicker-game-speed-v1", String(speed));
  await import("./main");
  expect(harness.actions).toBeDefined(); expect(frames).toHaveLength(1);
  return harness.actions!;
}

function renderFrames(count: number, fps = 60): void {
  const startedAt = now;
  for (let frame = 1; frame <= count; frame += 1) {
    const next = startedAt + frame * 1000 / fps;
    vi.advanceTimersByTime(next - now); now = next;
    const callback = frames.shift(); expect(callback).toBeDefined(); callback!(now);
    expect(frames).toHaveLength(1);
  }
}

describe("main game clock integration", () => {
  it("opens a clicked cache without starting a held dig or spending it", async () => {
    harness.state!.sealedCaches = 2;
    const actions = await startGame(4); harness.scene.isCacheTarget.mockReturnValue(true);
    actions.onDrillStart({ x: .68, y: .24 }); renderFrames(120);
    expect(harness.view.openDiscovery).toHaveBeenCalledWith("cache");
    expect(harness.manualDrill).not.toHaveBeenCalled(); expect(harness.state!.sealedCaches).toBe(2);
  });

  it("reveals a newly entered event without a blocking descent receipt", async () => {
    harness.state!.awaitingDescent = true;
    const actions = await startGame(4); actions.onDescend();
    expect(harness.state!.layerIndex).toBe(1); expect(harness.state!.eventSeconds).toBe(18);
    expect(harness.view.openDiscovery).toHaveBeenCalledWith("event"); expect(harness.view.toast).not.toHaveBeenCalled();
  });

  it.each([1, 4] as const)("repeats a held tool in game time at ×%i while drawing once per real frame", async (speed) => {
    const actions = await startGame(speed);
    actions.onDrillStart({ x: .5, y: .5 });
    expect(harness.manualDrill).toHaveBeenCalledTimes(1);
    renderFrames(180);
    expect(harness.manualDrill).toHaveBeenCalledTimes(1 + Math.floor(3 * speed / .24));
    expect(harness.scene.showDigIncome).toHaveBeenCalledTimes(harness.manualDrill.mock.calls.length);
    expect(harness.scene.showDigIncome).toHaveBeenLastCalledWith({ x: .5, y: .5 }, 1, false, harness.state!.combo);
    expect(harness.scene.draw).toHaveBeenCalledTimes(180);
    expect(harness.scene.advance).toHaveBeenCalledTimes(180 * speed);
    expect(harness.advanceTime).toHaveBeenCalledTimes(180 * speed);
    expect(harness.advanceTime.mock.calls.reduce((sum, [, seconds]) => sum + seconds, 0)).toBeCloseTo(3 * speed, 10);
    expect(harness.advanceTime.mock.calls.reduce((sum, call) => sum + call[4]!, 0)).toBeCloseTo(3, 10);
    expect(harness.scene.advance.mock.calls.map(([seconds]) => seconds)).toEqual(harness.advanceTime.mock.calls.map(([, seconds]) => seconds));
    actions.onDrillEnd();
    const hits = harness.manualDrill.mock.calls.length;
    renderFrames(60);
    expect(harness.manualDrill).toHaveBeenCalledTimes(hits);
    expect(harness.scene.clearDigTarget).toHaveBeenCalled();
  });

  it("runs a tool shortcut once without starting a hold", async () => {
    const actions = await startGame(4);
    actions.onDrillTool("striker-0");
    expect(harness.scene.resolveToolTarget).toHaveBeenCalledWith("striker-0");
    expect(harness.manualDrill).toHaveBeenCalledTimes(1);
    renderFrames(180);
    expect(harness.manualDrill).toHaveBeenCalledTimes(1);
  });

  it("records each positive digging delta once and excludes sales, refreshes, and nonpositive deltas", async () => {
    const actions = await startGame(4), state = harness.state!;
    expect(harness.view.recordDigIncome).not.toHaveBeenCalled();
    for (const gain of [3, 0, -2]) {
      harness.manualDrill.mockImplementationOnce((current) => { current.dirt += gain; return Math.max(0, gain); });
      actions.onDrillTool("striker-0");
    }
    expect(harness.scene.showDigIncome.mock.calls).toEqual([[{ x: .5, y: .5 }, 3, false, state.combo]]);
    for (const gain of [.25, 0, -.1, .75]) harness.advanceTime.mockImplementationOnce((current) => { current.dirt += gain; });
    renderFrames(1);
    expect(harness.view.recordDigIncome.mock.calls).toEqual([[3], [.25], [.75]]);
    const treasure = TREASURES[0]; state.inventory[treasure.id] = 2;
    const beforeSale = state.dirt;
    actions.onSellItem(treasure.id); actions.onSell(); actions.onBeginDecode();
    expect(state.dirt).toBeGreaterThan(beforeSale);
    expect(state.inventory[treasure.id]).toBe(0);
    renderFrames(30);
    expect(harness.view.recordDigIncome.mock.calls).toEqual([[3], [.25], [.75]]);
    expect(harness.scene.showDigIncome.mock.calls).toEqual([[{ x: .5, y: .5 }, 3, false, state.combo]]);
    expect(harness.view.animateDirtGain).toHaveBeenCalled();
  });
});
