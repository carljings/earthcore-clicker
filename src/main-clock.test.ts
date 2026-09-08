import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TREASURES } from "./game/content";
import { ENVELOPE_KEY, exportPortableSave, readLocalEnvelope } from "./game/save";
import { createEnvelope, decodeSave, type SaveEnvelope } from "./game/save-envelope";
import { createInitialState } from "./game/state";
import type { GameState } from "./game/types";
import type { GameViewActions } from "./ui/game-view";

const harness = vi.hoisted(() => ({
  state: undefined as GameState | undefined,
  actions: undefined as GameViewActions | undefined,
  manualDrill: vi.fn<typeof import("./game/simulation").manualDrill>(),
  advanceTime: vi.fn<typeof import("./game/simulation").advanceTime>(),
  estimateOffline: vi.fn<typeof import("./game/simulation").estimateOffline>(),
  saveGame: vi.fn<typeof import("./game/save").saveGame>(),
  loseTabControl: undefined as (() => void) | undefined,
  releaseTabControl: vi.fn(),
  view: { canvas: {}, openDiscovery: vi.fn(), render: vi.fn(), toast: vi.fn(), animateDirtGain: vi.fn(), animateSale: vi.fn(), celebrate: vi.fn(), recordDigIncome: vi.fn(), setSaveStatus: vi.fn() },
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
vi.mock("./game/tab-control", () => ({ acquireTabControl: async () => ({ release: harness.releaseTabControl, lost: new Promise<void>((resolve) => { harness.loseTabControl = resolve; }) }) }));
vi.mock("./game/save", async (importOriginal) => ({
  ...await importOriginal<typeof import("./game/save")>(),
  loadGame: () => ({ state: harness.state, offlineSeconds: 0, offlineDirt: 0, offlineTreasures: 0 }), saveGame: harness.saveGame
}));
vi.mock("./game/actions", async (importOriginal) => ({ ...await importOriginal<typeof import("./game/actions")>(), unlockBadges: () => [] }));
vi.mock("./game/simulation", async (importOriginal) => ({
  ...await importOriginal<typeof import("./game/simulation")>(), manualDrill: harness.manualDrill, advanceTime: harness.advanceTime, estimateOffline: harness.estimateOffline
}));

let now = 0, frameId = 0, frames: { id: number; callback: FrameRequestCallback }[] = [];
let documentEvents = new Map<string, EventListener>(), windowEvents = new Map<string, EventListener>();

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(0);
  now = 0; frameId = 0; frames = []; documentEvents = new Map(); windowEvents = new Map(); harness.state = createInitialState(0); harness.actions = undefined;
  harness.scene.isCacheTarget.mockReturnValue(false);
  harness.manualDrill.mockImplementation((state) => { state.dirt += 1; return 1; });
  harness.advanceTime.mockImplementation(() => {});
  harness.estimateOffline.mockImplementation((state, seconds) => { const capped = Math.min(28800, seconds); state.dirt += capped; return { seconds: capped, dirt: capped, treasures: 0 }; });
  harness.saveGame.mockImplementation((state, _storage, timestamp = Date.now()) => { state.lastSavedAt = timestamp; return true; });
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
  vi.stubGlobal("localStorage", storage); vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("location", { search: "", origin: "http://localhost", reload: vi.fn() });
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("document", { hidden: false, querySelector: () => ({ addEventListener: vi.fn() }), addEventListener: (type: string, listener: EventListener) => documentEvents.set(type, listener) });
  vi.stubGlobal("window", { setInterval, clearInterval, setTimeout, clearTimeout, addEventListener: (type: string, listener: EventListener) => windowEvents.set(type, listener) });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { const id = ++frameId; frames.push({ id, callback }); return id; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => { frames = frames.filter((frame) => frame.id !== id); });
});

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

async function startGame(speed: 1 | 4 = 1): Promise<GameViewActions> {
  localStorage.setItem("earthcore-clicker-game-speed-v1", String(speed));
  await import("./main");
  expect(harness.actions).toBeDefined(); expect(frames).toHaveLength(document.hidden ? 0 : 1);
  return harness.actions!;
}

function renderFrames(count: number, fps = 60): void {
  const startedAt = now;
  for (let frame = 1; frame <= count; frame += 1) {
    const next = startedAt + frame * 1000 / fps;
    vi.advanceTimersByTime(next - now); now = next;
    const pending = frames.shift(); expect(pending).toBeDefined(); pending!.callback(now);
    expect(frames).toHaveLength(1);
  }
}

function changeVisibility(hidden: boolean): void {
  Object.assign(document, { hidden }); documentEvents.get("visibilitychange")!(new Event("visibilitychange"));
}

function elapse(milliseconds: number): void { vi.advanceTimersByTime(milliseconds); now += milliseconds; }

describe("main game clock integration", () => {
  it("pauses hidden frames and keeps autosaves from advancing the unsettled timestamp", async () => {
    const actions = await startGame(4); actions.onDrillStart({ x: .5, y: .5 }); renderFrames(60);
    changeVisibility(true);
    const savedAt = harness.state!.lastSavedAt, saves = harness.saveGame.mock.calls.length, advances = harness.advanceTime.mock.calls.length, hits = harness.manualDrill.mock.calls.length, draws = harness.scene.draw.mock.calls.length;
    expect(frames).toHaveLength(0);
    elapse(35_000);
    expect(harness.saveGame).toHaveBeenCalledTimes(saves); expect(harness.state!.lastSavedAt).toBe(savedAt);
    expect(harness.advanceTime).toHaveBeenCalledTimes(advances); expect(harness.manualDrill).toHaveBeenCalledTimes(hits); expect(harness.scene.draw).toHaveBeenCalledTimes(draws);
    expect(harness.estimateOffline).not.toHaveBeenCalled();
    actions.onExportSave(); expect(harness.state!.lastSavedAt).toBe(savedAt);
  });

  it("settles a background interval once at normal speed and resumes without catching up held input", async () => {
    const actions = await startGame(4); actions.onDrillStart({ x: .5, y: .5 }); renderFrames(1);
    changeVisibility(true); const hits = harness.manualDrill.mock.calls.length; elapse(30_000); changeVisibility(false);
    expect(harness.estimateOffline).toHaveBeenCalledTimes(1); expect(harness.estimateOffline.mock.calls[0][1]).toBe(30);
    const advances = harness.advanceTime.mock.calls.length;
    renderFrames(1);
    expect(harness.advanceTime.mock.calls.slice(advances).reduce((sum, [, seconds]) => sum + seconds, 0)).toBeCloseTo(4 / 60, 10);
    renderFrames(60); expect(harness.manualDrill).toHaveBeenCalledTimes(hits);
    changeVisibility(false); expect(harness.estimateOffline).toHaveBeenCalledTimes(1); expect(frames).toHaveLength(1);
    expect(harness.view.toast).toHaveBeenCalledWith(expect.stringContaining("30 秒"));
    expect(harness.view.toast).toHaveBeenCalledWith(expect.stringContaining("×1"));
  });

  it("preserves the full hidden interval when the page closes before returning", async () => {
    await startGame(); renderFrames(60); changeVisibility(true); const savedAt = harness.state!.lastSavedAt;
    elapse(90_000); windowEvents.get("pagehide")!(new Event("pagehide"));
    expect(harness.state!.lastSavedAt).toBe(savedAt); expect(Date.now() - harness.state!.lastSavedAt).toBe(90_000);
    expect(harness.estimateOffline).not.toHaveBeenCalled(); expect(frames).toHaveLength(0);
  });

  it.each([.5, 1.9])("settles a %s-second background interval fully at x1 without carrying x4 frame debt", async (seconds) => {
    await startGame(4); renderFrames(1, 400); changeVisibility(true); elapse(seconds * 1000); changeVisibility(false);
    expect(harness.estimateOffline).toHaveBeenCalledTimes(1); expect(harness.estimateOffline.mock.calls[0][1]).toBe(seconds);
    expect(harness.state!.dirt).toBeCloseTo(seconds, 10);
    renderFrames(1, 400); expect(harness.advanceTime).not.toHaveBeenCalled();
    renderFrames(1); expect(harness.advanceTime.mock.calls.reduce((sum, [, gameSeconds]) => sum + gameSeconds, 0)).toBeCloseTo(4 / 60, 10);
    expect(frames).toHaveLength(1);
    if (seconds < 1) expect(harness.view.toast).not.toHaveBeenCalled();
    else expect(harness.view.toast).toHaveBeenCalledWith(expect.stringContaining("离线作业 1 秒"));
  });

  it("starts an initially hidden page paused and applies the eight-hour cap on return", async () => {
    Object.assign(document, { hidden: true }); await startGame(4); elapse(9 * 60 * 60 * 1000); changeVisibility(false);
    expect(harness.estimateOffline).toHaveBeenCalledTimes(1); expect(harness.estimateOffline.mock.calls[0][1]).toBe(9 * 60 * 60);
    expect(harness.state!.dirt).toBe(8 * 60 * 60); expect(harness.state!.lastSavedAt).toBe(Date.now()); expect(frames).toHaveLength(1);
    expect(harness.view.toast).toHaveBeenCalledWith(expect.stringContaining("8 小时"));
    expect(harness.view.toast).toHaveBeenCalledWith(expect.stringContaining("上限"));
  });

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

function delayedResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((complete) => { resolve = complete; });
  return { promise, resolve };
}

function cloudResponse(envelope: SaveEnvelope | null): Response {
  return new Response(JSON.stringify({ code: 0, data: envelope
    ? { exists: true, gameKey: "earthcore-clicker", revision: 1, envelope: { version: 1, data: envelope } }
    : { exists: false, gameKey: "earthcore-clicker", revision: 0 } }));
}

async function startPersistentGame(): Promise<GameViewActions> {
  const actual = await vi.importActual<typeof import("./game/save")>("./game/save");
  harness.saveGame.mockImplementation(actual.saveGame);
  sessionStorage.setItem("earthcore-clicker-member-session-v1", JSON.stringify({ userId: 1, accessToken: "test-only-token" }));
  harness.state!.dirt = 100;
  return startGame();
}

describe("main save lifecycle", () => {
  it.each(["local", "equal", "upload"])("keeps live and saved gains when a delayed %s response arrives", async (source) => {
    const reply = delayedResponse(), fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(reply.promise)
      .mockImplementationOnce(async (_url, init) => cloudResponse(JSON.parse(String(init?.body)).envelope.data));
    vi.stubGlobal("fetch", fetcher);
    const actions = await startPersistentGame(), original = harness.state!;
    const request = source === "upload" ? actions.onCloudUpload() : actions.onCloudSync();
    const uploaded = readLocalEnvelope()!;
    harness.advanceTime.mockImplementation((state) => { state.dirt += 1; }); renderFrames(60);
    actions.onExportSave();
    const earned = original.dirt;
    expect(earned).toBeGreaterThan(uploaded.state.dirt);
    reply.resolve(cloudResponse(source === "equal" ? uploaded : null));
    await request;
    expect(harness.scene.setState).toHaveBeenLastCalledWith(original);
    expect(original.dirt).toBe(earned);
    expect(readLocalEnvelope()!.state.dirt).toBe(earned);
  });

  it("keeps even unsaved automatic gains when a smart sync finds a newer remote run", async () => {
    const reply = delayedResponse(); vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockReturnValue(reply.promise));
    const actions = await startPersistentGame(), request = actions.onCloudSync(), local = readLocalEnvelope()!;
    const rejected = expect(request).rejects.toThrow("本地已有新进度");
    harness.advanceTime.mockImplementation((state) => { state.dirt += 1; }); renderFrames(60);
    const earned = harness.state!.dirt;
    expect(readLocalEnvelope()!.state.dirt).toBe(100);
    reply.resolve(cloudResponse({ ...local, revision: local.revision + 100, state: { ...local.state, dirt: 900 } }));
    await rejected;
    expect(harness.state!.dirt).toBe(earned);
    actions.onExportSave(); expect(readLocalEnvelope()!.state.dirt).toBe(earned);
  });

  it("does not mistake a timestamp-only autosave for new game progress", async () => {
    const reply = delayedResponse(); vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockReturnValue(reply.promise));
    const actions = await startPersistentGame(), request = actions.onCloudSync(), local = readLocalEnvelope()!;
    elapse(10000);
    reply.resolve(cloudResponse({ ...local, revision: local.revision + 100, state: { ...local.state, dirt: 900 } }));
    await expect(request).resolves.toContain("云端进度");
    expect(readLocalEnvelope()!.state.dirt).toBe(900);
  });

  it.each(["sync", "download", "upload"])("cancels a delayed %s after importing a different run", async (operation) => {
    const reply = delayedResponse(), fetcher = vi.fn<typeof fetch>().mockReturnValue(reply.promise); vi.stubGlobal("fetch", fetcher);
    const actions = await startPersistentGame();
    const request = operation === "sync" ? actions.onCloudSync() : operation === "download" ? actions.onCloudDownload() : actions.onCloudUpload();
    const rejected = expect(request).rejects.toThrow("已取消");
    const next = createInitialState(0); next.dirt = 400;
    expect(actions.onImportSave(exportPortableSave(next)).ok).toBe(true);
    expect((fetcher.mock.calls[0][1]!.signal as AbortSignal).aborted).toBe(true);
    reply.resolve(cloudResponse(operation === "download" ? createEnvelope({ ...next, dirt: 900 }) : null));
    await rejected;
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(readLocalEnvelope()!.state.dirt).toBe(400);
  });

  it.each(["import", "download"])("starts a fresh hidden interval when a %s replaces the run in the background", async (operation) => {
    const reply = delayedResponse(); vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockReturnValue(reply.promise));
    const actions = await startPersistentGame(), next = createInitialState(0); next.dirt = 400;
    const request = operation === "download" ? actions.onCloudDownload() : null;
    changeVisibility(true); elapse(30000);
    if (request) { reply.resolve(cloudResponse(createEnvelope(next))); await request; }
    else expect(actions.onImportSave(exportPortableSave(next)).ok).toBe(true);
    expect(harness.estimateOffline).not.toHaveBeenCalled();
    expect(readLocalEnvelope()!.state.dirt).toBe(400);
    expect(readLocalEnvelope()!.state.lastSavedAt).toBe(30000);
    elapse(5000); changeVisibility(false);
    expect(harness.estimateOffline).toHaveBeenCalledTimes(1);
    expect(harness.estimateOffline.mock.calls[0][1]).toBe(5);
    expect(readLocalEnvelope()!.state.dirt).toBe(405);
  });

  it.each(["logout", "pagehide", "reset"])("does not apply an old download after %s", async (operation) => {
    const reply = delayedResponse(), fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(reply.promise)
      .mockResolvedValue(new Response(JSON.stringify({ code: 0, data: true }))); vi.stubGlobal("fetch", fetcher);
    const actions = await startPersistentGame(), request = actions.onCloudDownload();
    const rejected = expect(request).rejects.toThrow("已取消");
    if (operation === "logout") await actions.onMemberLogout();
    else if (operation === "pagehide") windowEvents.get("pagehide")!(new Event("pagehide"));
    else actions.onClearSave();
    expect((fetcher.mock.calls[0][1]!.signal as AbortSignal).aborted).toBe(true);
    reply.resolve(cloudResponse(createEnvelope({ ...createInitialState(), dirt: 900 })));
    await rejected;
    expect(readLocalEnvelope()!.state.dirt).toBe(operation === "reset" ? 0 : 100);
  });

  it("never saves a displaced tab over its successor, including unload and pending cloud responses", async () => {
    const reply = delayedResponse(), fetcher = vi.fn<typeof fetch>().mockReturnValue(reply.promise); vi.stubGlobal("fetch", fetcher);
    const actions = await startPersistentGame(), request = actions.onCloudDownload();
    const rejected = expect(request).rejects.toThrow("已取消");
    const successor = createInitialState(); successor.dirt = 900;
    localStorage.setItem(ENVELOPE_KEY, JSON.stringify(createEnvelope(successor)));
    const saves = harness.saveGame.mock.calls.length;
    harness.loseTabControl!(); await Promise.resolve();
    expect(location.reload).toHaveBeenCalledTimes(1); expect(frames).toHaveLength(0);
    expect((fetcher.mock.calls[0][1]!.signal as AbortSignal).aborted).toBe(true);
    windowEvents.get("beforeunload")!(new Event("beforeunload"));
    windowEvents.get("pagehide")!(new Event("pagehide")); elapse(10000);
    actions.onExportSave();
    expect(actions.onImportSave(exportPortableSave({ ...successor, dirt: 400 })).ok).toBe(false);
    actions.onClearSave();
    reply.resolve(cloudResponse(createEnvelope({ ...successor, dirt: 400 }))); await rejected;
    expect(harness.saveGame).toHaveBeenCalledTimes(saves);
    expect(harness.releaseTabControl).not.toHaveBeenCalled();
    expect(readLocalEnvelope()!.state.dirt).toBe(900);
  });

  it.each(["import", "download", "sync"])("commits the receive-time baseline before a %s follow-up save can fail", async (operation) => {
    const reply = delayedResponse(); vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockReturnValue(reply.promise));
    const actions = await startPersistentGame(); elapse(60000);
    const incoming = createInitialState(0); incoming.dirt = 400;
    const request = operation === "download" ? actions.onCloudDownload() : operation === "sync" ? actions.onCloudSync() : null;
    const setItem = localStorage.setItem; let writes = 0;
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === ENVELOPE_KEY && ++writes > 1) throw new Error("storage became full after the first commit");
      setItem(key, value);
    });
    if (request) { reply.resolve(cloudResponse({ ...createEnvelope(incoming), revision: 999 })); await request; }
    else expect(actions.onImportSave(exportPortableSave(incoming, localStorage, 0)).ok).toBe(true);
    expect(harness.view.setSaveStatus).toHaveBeenLastCalledWith(false);
    expect(readLocalEnvelope()!.state).toMatchObject({ dirt: 400, lastSavedAt: 60000 });
    const actual = await vi.importActual<typeof import("./game/save")>("./game/save");
    expect(actual.loadGame(localStorage, Date.now())).toMatchObject({ offlineSeconds: 0, state: { dirt: 400 } });
  });

  it("clears held input and fractional frame debt when a visible import replaces the run", async () => {
    const actions = await startPersistentGame(); actions.onGameSpeedChange(4);
    actions.onDrillStart({ x: .5, y: .5 }); renderFrames(1, 400);
    const next = createInitialState(0); next.dirt = 400;
    actions.onImportSave(exportPortableSave(next));
    const hits = harness.manualDrill.mock.calls.length;
    renderFrames(1, 400); expect(harness.advanceTime).not.toHaveBeenCalled();
    renderFrames(60); expect(harness.manualDrill).toHaveBeenCalledTimes(hits);
    expect(readLocalEnvelope()!.state.dirt).toBe(400);
  });

  it("reports save failures while exporting the latest in-memory progress", async () => {
    const actions = await startPersistentGame(); harness.state!.dirt = 900;
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("storage is full"); });
    const code = actions.onExportSave();
    expect(harness.view.setSaveStatus).toHaveBeenLastCalledWith(false);
    expect(decodeSave(code!)!.state.dirt).toBe(900);
    expect(readLocalEnvelope()!.state.dirt).toBe(100);
  });

  it("keeps the current page, live progress, and both save generations when reset cannot commit", async () => {
    const actions = await startPersistentGame(); harness.state!.dirt = 999; actions.onExportSave();
    const legacy = createInitialState(); legacy.dirt = 123;
    localStorage.setItem("earthcore-clicker-save-v1", JSON.stringify(legacy));
    localStorage.setItem("earthcore-clicker-envelope-v1", JSON.stringify(createEnvelope(legacy)));
    const keys = [ENVELOPE_KEY, "earthcore-clicker-save-v2", "earthcore-clicker-save-v1", "earthcore-clicker-envelope-v1"];
    const original = keys.map(key => localStorage.getItem(key)), removeItem = vi.spyOn(localStorage, "removeItem");
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("storage is full"); });
    actions.onClearSave();
    expect(location.reload).not.toHaveBeenCalled(); expect(harness.releaseTabControl).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled(); expect(keys.map(key => localStorage.getItem(key))).toEqual(original);
    expect(harness.state!.dirt).toBe(999); expect(readLocalEnvelope()!.state.dirt).toBe(999);
    expect(harness.view.setSaveStatus).toHaveBeenLastCalledWith(false);
    expect(harness.view.toast).toHaveBeenLastCalledWith(expect.stringContaining("重开失败，原有进度已保留"));
    harness.advanceTime.mockImplementation(state => { state.dirt += 1; }); renderFrames(1);
    expect(harness.state!.dirt).toBeGreaterThan(999);
    expect(decodeSave(actions.onExportSave()!)!.state.dirt).toBe(harness.state!.dirt);
  });
});
