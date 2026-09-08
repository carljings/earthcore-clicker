import { estimateOffline } from "./simulation";
import { createEnvelope, decodeSave, encodeSave, parseEnvelope, type SaveEnvelope } from "./save-envelope";
import { createInitialState, normalizeState } from "./state";
import type { GameState } from "./types";

export const SAVE_KEY = "earthcore-clicker-save-v2";
export const ENVELOPE_KEY = "earthcore-clicker-envelope-v2";
const LEGACY_SAVE_KEY = "earthcore-clicker-save-v1";
const LEGACY_ENVELOPE_KEY = "earthcore-clicker-envelope-v1";

export function saveGame(state: GameState, storage: Storage = localStorage, now = Date.now()): boolean {
  try {
    const envelope = createEnvelope({ ...state, lastSavedAt: now }, readLocalEnvelope(storage, now), now);
    writeLocalEnvelope(envelope, storage); state.lastSavedAt = now; return true;
  }
  catch { return false; }
}

export function resetLocalSave(storage: Storage = localStorage, now = Date.now()): GameState | null {
  const state = createInitialState(now); return saveGame(state, storage, now) ? state : null;
}

export function loadGame(storage: Storage = localStorage, now = Date.now()): { state: GameState; envelope: SaveEnvelope; offlineSeconds: number; offlineDirt: number; offlineTreasures: number } {
  try {
    // An old open tab can keep writing v1. Once v2 exists, it is the only authority,
    // including when one v2 entry is damaged or a previous write was interrupted.
    const hasCurrentSave = storage.getItem(ENVELOPE_KEY) !== null || storage.getItem(SAVE_KEY) !== null;
    const storedEnvelope = readEnvelope(storage, hasCurrentSave ? ENVELOPE_KEY : LEGACY_ENVELOPE_KEY, now), raw = storage.getItem(hasCurrentSave ? SAVE_KEY : LEGACY_SAVE_KEY);
    const state = storedEnvelope?.state ?? normalizeState(raw ? JSON.parse(raw) as Partial<GameState> & Record<string, unknown> : {}, now);
    const offline = estimateOffline(state, Math.max(0, now - state.lastSavedAt) / 1000);
    state.lastSavedAt = now;
    const envelope = storedEnvelope ? { ...storedEnvelope, state } : createEnvelope(state, null, now);
    if (!hasCurrentSave) {
      try { writeLocalEnvelope(envelope, storage); }
      catch { /* Keep a successfully loaded run usable when storage is unavailable. */ }
    }
    return { state, envelope, offlineSeconds: offline.seconds, offlineDirt: offline.dirt, offlineTreasures: offline.treasures };
  } catch {
    const state = normalizeState({}, now);
    return { state, envelope: createEnvelope(state, null, now), offlineSeconds: 0, offlineDirt: 0, offlineTreasures: 0 };
  }
}

export function readLocalEnvelope(storage: Storage = localStorage, now = Date.now()): SaveEnvelope | null {
  return readEnvelope(storage, ENVELOPE_KEY, now);
}

function readEnvelope(storage: Storage, key: string, now: number): SaveEnvelope | null {
  try { const raw = storage.getItem(key); return raw ? parseEnvelope(JSON.parse(raw), now) : null; }
  catch { return null; }
}

export function exportPortableSave(state: GameState, storage: Storage = localStorage, now = Date.now()): string {
  return encodeSave(createEnvelope({ ...state, lastSavedAt: now }, readLocalEnvelope(storage, now), now));
}

export function importPortableSave(code: string, storage: Storage = localStorage, now = Date.now()): GameState | null {
  const envelope = decodeSave(code, now);
  if (!envelope) return null;
  envelope.state.lastSavedAt = now;
  try { writeLocalEnvelope(envelope, storage); return envelope.state; }
  catch { return null; }
}

export function writeLocalEnvelope(envelope: SaveEnvelope, storage: Storage = localStorage): void {
  storage.setItem(ENVELOPE_KEY, JSON.stringify(envelope));
  try { storage.setItem(SAVE_KEY, JSON.stringify(envelope.state)); }
  catch { /* The committed envelope is authoritative; the raw save is a compatibility mirror. */ }
}
