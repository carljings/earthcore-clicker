import { describe, expect, it } from "vitest";
import { ENVELOPE_KEY, SAVE_KEY, exportPortableSave, importPortableSave, loadGame, readLocalEnvelope, resetLocalSave, saveGame, writeLocalEnvelope } from "./save";
import { createEnvelope, decodeSave } from "./save-envelope";
import { createInitialState, SAVE_VERSION } from "./state";

const LEGACY_SAVE_KEY = "earthcore-clicker-save-v1", LEGACY_ENVELOPE_KEY = "earthcore-clicker-envelope-v1";

function legacySave() {
  const state = { ...createInitialState(1_000), version: 6, runRules: undefined, dirt: 321, blockHealth: 10, terrain: Array.from({ length: 140 }, () => ({ stage: 0, health: 12 })) };
  state.terrain[7] = { stage: 2, health: 1_234 }; state.tools.striker = 3; state.workers.crawler = 2; state.inventory.amber = 4; state.discoveries = ["amber"]; state.skills.force = 2;
  return { envelopeVersion: 1, playerId: "legacy-player-1234", revision: 17, updatedAt: 1_000, state };
}

function storage(): Storage {
  const map = new Map<string, string>();
  return { get length() { return map.size; }, clear: () => map.clear(), getItem: (key) => map.get(key) ?? null, key: (index) => [...map.keys()][index] ?? null, removeItem: (key) => void map.delete(key), setItem: (key, value) => void map.set(key, value) };
}

describe("saves and migration", () => {
  it("starts independent empty browser stores from a clean all-grass run", () => {
    const first = storage(), second = storage(), firstLoad = loadGame(first, 1_000), secondLoad = loadGame(second, 1_000);
    expect(firstLoad.state.dirt).toBe(0); expect(secondLoad.state.dirt).toBe(0);
    expect(firstLoad.state.runRules).toBe(2); expect(secondLoad.state.runRules).toBe(2);
    expect(firstLoad.state.terrain.every((tile) => tile.stage === 0 && tile.health === 480)).toBe(true);
    expect(secondLoad.state.terrain.every((tile) => tile.stage === 0 && tile.health === 480)).toBe(true);
    expect(firstLoad.envelope.playerId).not.toBe(secondLoad.envelope.playerId);
    expect(first.getItem(SAVE_KEY)).not.toBeNull(); expect(first.getItem(ENVELOPE_KEY)).not.toBeNull();
    firstLoad.state.dirt = 500; saveGame(firstLoad.state, first, 2_000);
    expect(loadGame(second, 2_000).state.dirt).toBe(0);
  });

  it("round trips inventory and hired crews", () => {
    const store = storage(), game = createInitialState(1_000);
    game.inventory.amber = 3; game.discoveries.push("amber"); game.equipped.push("amber"); game.workers.crawler = 2; game.sealedCaches = 4; game.runStats.itemsSold = 9;
    saveGame(game, store, 2_000);
    const loaded = loadGame(store, 2_000).state;
    expect(loaded.inventory.amber).toBe(3);
    expect(loaded.workers.crawler).toBe(2);
    expect(loaded.sealedCaches).toBe(4);
    expect(loaded.runStats.itemsSold).toBe(9);
    expect(loaded.equipped).toEqual(["amber"]);
    expect(readLocalEnvelope(store, 2_000)?.revision).toBe(1);
    saveGame(loaded, store, 3_000);
    expect(readLocalEnvelope(store, 3_000)?.revision).toBe(2);
  });

  it("migrates the legacy envelope once while preserving identity and classic progress", () => {
    const store = storage(), legacy = legacySave(), original = JSON.stringify(legacy);
    store.setItem(LEGACY_ENVELOPE_KEY, original); store.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacy.state));
    const loaded = loadGame(store, 1_000);
    expect(loaded.envelope).toMatchObject({ playerId: legacy.playerId, revision: 17 });
    expect(loaded.state).toMatchObject({ version: SAVE_VERSION, runRules: 1, dirt: 321, blockHealth: 10, tools: { striker: 3 }, workers: { crawler: 2 }, skills: { force: 2 }, inventory: { amber: 4 }, discoveries: ["amber"] });
    expect(loaded.state.terrain).toEqual(legacy.state.terrain);
    expect(readLocalEnvelope(store, 1_000)?.state).toEqual(loaded.state);
    expect(store.getItem(LEGACY_ENVELOPE_KEY)).toBe(original);
  });

  it("migrates a raw legacy save when its envelope is missing", () => {
    const store = storage(), legacy = legacySave(); store.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacy.state));
    const loaded = loadGame(store, 1_000);
    expect(loaded.state).toMatchObject({ runRules: 1, dirt: 321, inventory: { amber: 4 } });
    expect(loaded.state.terrain).toEqual(legacy.state.terrain);
    expect(readLocalEnvelope(store, 1_000)?.state).toEqual(loaded.state);
  });

  it("ignores subsequent writes by an old open client without clamping the new terrain", () => {
    const store = storage(), state = createInitialState(1_000); state.dirt = 777; state.terrain[7] = { stage: 1, health: 50_000 };
    saveGame(state, store, 1_000);
    const legacy = legacySave(); legacy.revision = 99; legacy.updatedAt = 2_000;
    store.setItem(LEGACY_ENVELOPE_KEY, JSON.stringify(legacy)); store.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacy.state));
    const loaded = loadGame(store, 2_000).state;
    expect(loaded.runRules).toBe(2); expect(loaded.dirt).toBe(777); expect(loaded.terrain[7]).toEqual({ stage: 1, health: 50_000 });
    expect(loadGame(store, 2_000).state.terrain[7]).toEqual(loaded.terrain[7]);
  });

  it("never resurrects a legacy run after reset and two reloads", () => {
    const store = storage(), legacy = legacySave(), oldRaw = JSON.stringify(legacy.state);
    store.setItem(LEGACY_ENVELOPE_KEY, JSON.stringify(legacy)); store.setItem(LEGACY_SAVE_KEY, oldRaw);
    loadGame(store, 1_000); resetLocalSave(store, 2_000);
    for (const now of [2_000, 3_000]) {
      const loaded = loadGame(store, now).state;
      expect(loaded.runRules).toBe(2); expect(loaded.dirt).toBe(0); expect(loaded.tools.striker).toBe(0);
      expect(loaded.terrain.every((tile) => tile.stage === 0 && tile.health === 480)).toBe(true);
    }
    expect(store.getItem(LEGACY_SAVE_KEY)).toBe(oldRaw);
  });

  it("preserves all current and legacy saves when resetting cannot commit", () => {
    const store = storage(), state = createInitialState(1_000), legacy = legacySave();
    state.dirt = 999; legacy.state.dirt = 123;
    store.setItem(LEGACY_ENVELOPE_KEY, JSON.stringify(legacy)); store.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacy.state));
    expect(saveGame(state, store, 1_000)).toBe(true);
    const keys = [ENVELOPE_KEY, SAVE_KEY, LEGACY_ENVELOPE_KEY, LEGACY_SAVE_KEY], previous = keys.map((key) => store.getItem(key));
    store.setItem = () => { throw new Error("quota"); };
    expect(resetLocalSave(store, 2_000)).toBeNull();
    expect(keys.map((key) => store.getItem(key))).toEqual(previous);
    expect(loadGame(store, 2_000).state.dirt).toBe(999);
    expect(loadGame(store, 3_000).state.dirt).toBe(999);
  });

  it("does not fall back to legacy when a current namespace entry is damaged", () => {
    const store = storage(); store.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacySave().state)); store.setItem(ENVELOPE_KEY, "damaged");
    expect(loadGame(store, 1_000).state).toMatchObject({ runRules: 2, dirt: 0 });
  });

  it("keeps a migrated run available if writing the new namespace is denied", () => {
    const store = storage(); store.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacySave().state)); store.setItem = () => { throw new Error("quota"); };
    expect(loadGame(store, 1_000).state).toMatchObject({ runRules: 1, dirt: 321 });
  });

  it("round trips independent terrain stage and health", () => {
    const store = storage(), state = createInitialState(1_000); state.terrain[7] = { stage: 2, health: 1234 }; state.terrainCursor = 7;
    expect(saveGame(state, store, 2_000)).toBe(true);
    const loaded = loadGame(store, 2_000).state;
    expect(loaded.terrain[7]).toEqual({ stage: 2, health: 1234 }); expect(loaded.terrainCursor).toBe(7);
  });

  it("replaces the persisted run with an all-grass initial state before a reload can save again", () => {
    const store = storage(), state = createInitialState(1_000);
    state.dirt = 9_999; state.tools.striker = 3; state.workers.crawler = 2; state.terrain[0] = { stage: 4, health: 0 };
    saveGame(state, store, 2_000);
    const reset = resetLocalSave(store, 3_000);
    expect(reset).not.toBeNull();
    saveGame(reset!, store, 3_001);
    const loaded = loadGame(store, 3_001).state;
    expect(loaded.dirt).toBe(0); expect(loaded.tools.striker).toBe(0); expect(loaded.workers.crawler).toBe(0);
    expect(loaded.terrain.every((tile) => tile.stage === 0 && tile.health === 480)).toBe(true);
  });

  it("safely ignores corrupt saves", () => {
    const store = storage(); store.setItem(SAVE_KEY, "nope");
    expect(loadGame(store, 2_000).state.dirt).toBe(0);
  });

  it("migrates the previous save model without losing its main progress", () => {
    const store = storage();
    store.setItem(SAVE_KEY, JSON.stringify({ version: 1, dirt: 99, upgrades: { impact: 2, resonance: 1 }, devices: { drone: 3 }, research: { calibration: 1 }, layerIndex: 0, blockIndex: 0, blockHealth: 5 }));
    const loaded = loadGame(store, 2_000).state;
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.dirt).toBe(99);
    expect(loaded.tools.striker).toBe(2);
    expect(loaded.workers.crawler).toBe(3);
    expect(loaded.research.drive).toBe(1);
    expect(loaded.badges).toEqual([]);
    expect(loaded.relicFragments).toEqual([]);
    expect(loaded.runStats.commandsUsed).toBe(0);
    expect(loaded.workers.badger).toBe(0);
  });

  it("caps offline time at eight hours", () => {
    const store = storage(), game = createInitialState(0);
    game.workers.crawler = 1; saveGame(game, store, 0);
    expect(loadGame(store, 99 * 60 * 60 * 1000).offlineSeconds).toBe(8 * 60 * 60);
  });

  it("sanitizes unknown inventory and discovery entries", () => {
    const store = storage();
    store.setItem(SAVE_KEY, JSON.stringify({ version: 2, inventory: { amber: 2, malicious: 999 }, discoveries: ["amber", "<script>"] }));
    const loaded = loadGame(store, 0).state;
    expect(loaded.inventory.amber).toBe(2);
    expect(loaded.discoveries).toEqual(["amber"]);
  });

  it("maps legacy Chinese discoveries onto V3 treasure ids", () => {
    const store = storage();
    store.setItem(SAVE_KEY, JSON.stringify({ version: 1, discoveries: ["琥珀根脉", "螺旋化石", "磁性涡环"] }));
    expect(loadGame(store, 0).state.discoveries).toEqual(["amber", "fossil", "magneticInk"]);
  });

  it("backfills relic fragments for layers cleared by a pre-V4 save", () => {
    const store = storage();
    store.setItem(SAVE_KEY, JSON.stringify({ version: 3, layerIndex: 3, blockIndex: 0, blockHealth: 100, runStats: { layersCleared: 3 } }));
    expect(loadGame(store, 2_000).state.relicFragments).toEqual(["surfaceRelic", "sedimentRelic", "mantleRelic"]);
  });

  it("reports an unavailable storage backend without throwing", () => {
    const broken = storage(); broken.setItem = () => { throw new Error("quota"); };
    expect(saveGame(createInitialState(), broken)).toBe(false);
  });

  it("keeps the previous save and timestamp when the envelope cannot be committed", () => {
    const store = storage(), state = createInitialState(1_000); state.dirt = 100;
    saveGame(state, store, 2_000);
    const previousEnvelope = store.getItem(ENVELOPE_KEY), previousRaw = store.getItem(SAVE_KEY), write = store.setItem;
    store.setItem = (key, value) => { if (key === ENVELOPE_KEY) throw new Error("quota"); write(key, value); };
    state.dirt = 900;
    expect(saveGame(state, store, 3_000)).toBe(false);
    expect(state.lastSavedAt).toBe(2_000);
    expect(store.getItem(ENVELOPE_KEY)).toBe(previousEnvelope); expect(store.getItem(SAVE_KEY)).toBe(previousRaw);
    expect(loadGame(store, 3_000).state.dirt).toBe(100);
  });

  it("reports success and loads the new envelope when the compatibility mirror fails", () => {
    const store = storage(), state = createInitialState(1_000); state.dirt = 100;
    saveGame(state, store, 2_000);
    const previousRaw = store.getItem(SAVE_KEY), write = store.setItem;
    store.setItem = (key, value) => { if (key === SAVE_KEY) throw new Error("quota"); write(key, value); };
    state.dirt = 900;
    expect(saveGame(state, store, 3_000)).toBe(true);
    expect(state.lastSavedAt).toBe(3_000); expect(store.getItem(SAVE_KEY)).toBe(previousRaw);
    expect(readLocalEnvelope(store, 3_000)?.state).toMatchObject({ dirt: 900, lastSavedAt: 3_000 });
    expect(loadGame(store, 3_000).state.dirt).toBe(900);
  });

  it("throws on a failed envelope write without writing the compatibility mirror", () => {
    const store = storage(), write = store.setItem, envelope = createEnvelope(createInitialState(1_000), null, 1_000);
    store.setItem = (key, value) => { if (key === ENVELOPE_KEY) throw new Error("quota"); write(key, value); };
    expect(() => writeLocalEnvelope(envelope, store)).toThrow("quota");
    expect(store.getItem(SAVE_KEY)).toBeNull(); expect(store.getItem(ENVELOPE_KEY)).toBeNull();
  });

  it("imports a committed envelope even when writing the compatibility mirror fails", () => {
    const source = storage(), target = storage(), state = createInitialState(1_000), write = target.setItem; state.dirt = 900;
    target.setItem = (key, value) => { if (key === SAVE_KEY) throw new Error("quota"); write(key, value); };
    const code = exportPortableSave(state, source, 2_000);
    expect(importPortableSave(code, target, 2_000)?.dirt).toBe(900);
    expect(loadGame(target, 2_000).state.dirt).toBe(900);
  });

  it("commits the import time before a later save can fail and replay historical offline income", () => {
    const source = storage(), target = storage(), state = createInitialState(1_000), write = target.setItem;
    state.dirt = 400; state.tools.striker = 1; state.workers.crawler = 1;
    let commits = 0;
    target.setItem = (key, value) => { if (key === ENVELOPE_KEY && ++commits > 1) throw new Error("quota"); write(key, value); };
    const imported = importPortableSave(exportPortableSave(state, source, 1_000), target, 60_000);
    expect(imported).toMatchObject({ dirt: 400, lastSavedAt: 60_000 });
    expect(readLocalEnvelope(target, 60_000)?.state.lastSavedAt).toBe(60_000);
    expect(saveGame(imported!, target, 60_000)).toBe(false);
    const reloaded = loadGame(target, 60_000);
    expect(reloaded.offlineSeconds).toBe(0); expect(reloaded.state.dirt).toBe(400);
  });

  it("exports and imports a portable cross-browser code", () => {
    const source = storage(), target = storage(), state = createInitialState(1000); state.dirt = 7654;
    saveGame(state, source, 2000);
    const code = exportPortableSave(state, source, 2000);
    expect(code.startsWith("EC1.")).toBe(true);
    expect(importPortableSave(code, target, 2000)?.dirt).toBe(7654);
    expect(target.getItem(ENVELOPE_KEY)).not.toBeNull();
  });

  it("exports the current in-memory progress without saving or changing its timestamp", () => {
    const store = storage(), state = createInitialState(1_000); state.dirt = 100;
    saveGame(state, store, 2_000);
    const previous = readLocalEnvelope(store, 2_000), saved = store.getItem(ENVELOPE_KEY);
    state.dirt = 900; store.setItem = () => { throw new Error("quota"); };
    expect(saveGame(state, store, 3_000)).toBe(false);
    const before = JSON.stringify(state), code = exportPortableSave(state, store, 3_000), exported = decodeSave(code, 3_000);
    expect(exported).toMatchObject({ playerId: previous?.playerId, revision: 2, updatedAt: 3_000, state: { dirt: 900, lastSavedAt: 3_000 } });
    expect(JSON.stringify(state)).toBe(before); expect(state.lastSavedAt).toBe(2_000);
    expect(store.getItem(ENVELOPE_KEY)).toBe(saved);
  });

  it("exports current progress when storage cannot be read or written", () => {
    const broken = storage(), state = createInitialState(1_000); state.dirt = 900;
    broken.getItem = () => { throw new Error("denied"); }; broken.setItem = () => { throw new Error("denied"); };
    const code = exportPortableSave(state, broken, 2_000);
    expect(decodeSave(code, 2_000)?.state).toMatchObject({ dirt: 900, lastSavedAt: 2_000 });
    expect(state.lastSavedAt).toBe(1_000);
  });
});
