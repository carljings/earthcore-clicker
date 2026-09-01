import { describe, expect, it } from "vitest";
import { SAVE_KEY, loadGame, saveGame } from "./save";
import { createInitialState } from "./state";

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value)
  };
}

describe("saves", () => {
  it("round trips a versioned state", () => {
    const store = storage();
    const game = createInitialState(1_000);
    game.dirt = 42;
    saveGame(game, store, 2_000);
    expect(loadGame(store, 2_000).state.dirt).toBe(42);
  });

  it("safely ignores corrupt saves", () => {
    const store = storage();
    store.setItem(SAVE_KEY, "nope");
    expect(loadGame(store, 2_000).state.dirt).toBe(0);
  });

  it("caps offline time at eight hours", () => {
    const store = storage();
    const game = createInitialState(0);
    game.devices.drone = 1;
    saveGame(game, store, 0);
    expect(loadGame(store, 99 * 60 * 60 * 1000).offlineSeconds).toBe(8 * 60 * 60);
  });

  it("rejects valid JSON with non-finite game coordinates", () => {
    const store = storage();
    store.setItem(SAVE_KEY, JSON.stringify({ version: 1, layerIndex: "broken", dirt: 99 }));
    const loaded = loadGame(store, 2_000).state;
    expect(loaded.layerIndex).toBe(0);
    expect(loaded.dirt).toBe(0);
    expect(Number.isFinite(loaded.blockHealth)).toBe(true);
  });

  it("sanitizes nested levels and ignores unknown discoveries", () => {
    const store = storage();
    store.setItem(SAVE_KEY, JSON.stringify({
      version: 1,
      upgrades: { impact: "huge" },
      devices: { drone: -10 },
      research: { thermal: 99 },
      discoveries: ["琥珀根脉", "<img src=x onerror=alert(1)>"]
    }));
    const loaded = loadGame(store, 2_000).state;
    expect(loaded.upgrades.impact).toBe(0);
    expect(loaded.devices.drone).toBe(0);
    expect(loaded.research.thermal).toBe(1);
    expect(loaded.discoveries).toEqual(["琥珀根脉"]);
  });
});
