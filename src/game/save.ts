import { estimateOffline } from "./simulation";
import { createEnvelope, decodeSave, encodeSave, parseEnvelope, type SaveEnvelope } from "./save-envelope";
import { createInitialState, normalizeState } from "./state";
import type { GameState } from "./types";

export const SAVE_KEY = "earthcore-clicker-save-v1";
export const ENVELOPE_KEY = "earthcore-clicker-envelope-v1";

export function saveGame(state: GameState, storage: Storage = localStorage, now = Date.now()): boolean {
  try { state.lastSavedAt = now; const envelope = createEnvelope(state, readLocalEnvelope(storage, now), now); storage.setItem(SAVE_KEY, JSON.stringify(state)); storage.setItem(ENVELOPE_KEY, JSON.stringify(envelope)); return true; }
  catch { return false; }
}

export function resetLocalSave(storage: Storage = localStorage, now = Date.now()): GameState {
  storage.removeItem(SAVE_KEY); storage.removeItem(ENVELOPE_KEY);
  const state = createInitialState(now); saveGame(state, storage, now); return state;
}

export function loadGame(storage: Storage = localStorage, now = Date.now()): { state: GameState; envelope: SaveEnvelope; offlineSeconds: number; offlineDirt: number; offlineTreasures: number } {
  try {
    const storedEnvelope = readLocalEnvelope(storage, now), raw = storage.getItem(SAVE_KEY);
    const state = storedEnvelope?.state ?? normalizeState(raw ? JSON.parse(raw) as Partial<GameState> & Record<string, unknown> : {}, now);
    const offline = estimateOffline(state, Math.max(0, now - state.lastSavedAt) / 1000);
    state.lastSavedAt = now;
    const envelope = storedEnvelope ? { ...storedEnvelope, state } : createEnvelope(state, null, now);
    return { state, envelope, offlineSeconds: offline.seconds, offlineDirt: offline.dirt, offlineTreasures: offline.treasures };
  } catch {
    const state = normalizeState({}, now);
    return { state, envelope: createEnvelope(state, null, now), offlineSeconds: 0, offlineDirt: 0, offlineTreasures: 0 };
  }
}

export function readLocalEnvelope(storage: Storage = localStorage, now = Date.now()): SaveEnvelope | null {
  try { const raw = storage.getItem(ENVELOPE_KEY); return raw ? parseEnvelope(JSON.parse(raw), now) : null; }
  catch { return null; }
}

export function exportPortableSave(storage: Storage = localStorage, now = Date.now()): string | null {
  const envelope = readLocalEnvelope(storage, now);
  return envelope ? encodeSave(envelope) : null;
}

export function importPortableSave(code: string, storage: Storage = localStorage, now = Date.now()): GameState | null {
  const envelope = decodeSave(code, now);
  if (!envelope) return null;
  try { writeLocalEnvelope(envelope, storage); return envelope.state; }
  catch { return null; }
}

export function writeLocalEnvelope(envelope: SaveEnvelope, storage: Storage = localStorage): void {
  storage.setItem(ENVELOPE_KEY, JSON.stringify(envelope)); storage.setItem(SAVE_KEY, JSON.stringify(envelope.state));
}
