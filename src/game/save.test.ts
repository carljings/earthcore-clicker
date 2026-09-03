import { describe, expect, it } from "vitest";
import { ENVELOPE_KEY, SAVE_KEY, exportPortableSave, importPortableSave, loadGame, readLocalEnvelope, resetLocalSave, saveGame } from "./save";
import { createInitialState, SAVE_VERSION } from "./state";

function storage(): Storage {
  const map = new Map<string, string>();
  return { get length() { return map.size; }, clear: () => map.clear(), getItem: (key) => map.get(key) ?? null, key: (index) => [...map.keys()][index] ?? null, removeItem: (key) => void map.delete(key), setItem: (key, value) => void map.set(key, value) };
}

describe("saves and migration", () => {
  it("starts independent empty browser stores from a clean all-grass run", () => {
    const first = storage(), second = storage(), firstLoad = loadGame(first, 1_000), secondLoad = loadGame(second, 1_000);
    expect(firstLoad.state.dirt).toBe(0); expect(secondLoad.state.dirt).toBe(0);
    expect(firstLoad.state.terrain.every((tile) => tile.stage === 0 && tile.health === 12)).toBe(true);
    expect(secondLoad.state.terrain.every((tile) => tile.stage === 0 && tile.health === 12)).toBe(true);
    expect(firstLoad.envelope.playerId).not.toBe(secondLoad.envelope.playerId);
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
    saveGame(reset, store, 3_001);
    const loaded = loadGame(store, 3_001).state;
    expect(loaded.dirt).toBe(0); expect(loaded.tools.striker).toBe(0); expect(loaded.workers.crawler).toBe(0);
    expect(loaded.terrain.every((tile) => tile.stage === 0 && tile.health === 12)).toBe(true);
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

  it("exports and imports a portable cross-browser code", () => {
    const source = storage(), target = storage(), state = createInitialState(1000); state.dirt = 7654;
    saveGame(state, source, 2000);
    const code = exportPortableSave(source, 2000);
    expect(code?.startsWith("EC1.")).toBe(true);
    expect(importPortableSave(code!, target, 2000)?.dirt).toBe(7654);
    expect(target.getItem(ENVELOPE_KEY)).not.toBeNull();
  });
});
