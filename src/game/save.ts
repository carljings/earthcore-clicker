import { estimateOffline } from "./simulation";
import { normalizeState } from "./state";
import type { GameState } from "./types";

export const SAVE_KEY = "earthcore-clicker-save-v1";

export function saveGame(state: GameState, storage: Storage = localStorage, now = Date.now()): void {
  state.lastSavedAt = now;
  storage.setItem(SAVE_KEY, JSON.stringify(state));
}

export function loadGame(storage: Storage = localStorage, now = Date.now()): { state: GameState; offlineSeconds: number; offlineDirt: number; offlineCrystals: number } {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) {
      const state = normalizeState({}, now);
      return { state, offlineSeconds: 0, offlineDirt: 0, offlineCrystals: 0 };
    }
    const state = normalizeState(JSON.parse(raw) as Partial<GameState>, now);
    const offline = estimateOffline(state, Math.max(0, now - state.lastSavedAt) / 1000);
    state.lastSavedAt = now;
    return { state, offlineSeconds: offline.seconds, offlineDirt: offline.dirt, offlineCrystals: offline.crystals };
  } catch {
    const state = normalizeState({}, now);
    return { state, offlineSeconds: 0, offlineDirt: 0, offlineCrystals: 0 };
  }
}
