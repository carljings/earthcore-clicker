import { normalizeState } from "./state";
import type { GameState } from "./types";

export const ENVELOPE_VERSION = 1;

export interface SaveEnvelope {
  envelopeVersion: number;
  playerId: string;
  revision: number;
  updatedAt: number;
  state: GameState;
}

export function createPlayerId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `player-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

export function createEnvelope(state: GameState, previous?: SaveEnvelope | null, now = Date.now()): SaveEnvelope {
  return { envelopeVersion: ENVELOPE_VERSION, playerId: previous?.playerId ?? createPlayerId(), revision: (previous?.revision ?? 0) + 1, updatedAt: now, state: normalizeState(state, now) };
}

export function parseEnvelope(value: unknown, now = Date.now()): SaveEnvelope | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<SaveEnvelope>;
  if (candidate.envelopeVersion !== ENVELOPE_VERSION || typeof candidate.playerId !== "string" || candidate.playerId.length < 8 || !Number.isFinite(candidate.revision) || !Number.isFinite(candidate.updatedAt) || !candidate.state) return null;
  return { envelopeVersion: ENVELOPE_VERSION, playerId: candidate.playerId, revision: Math.max(0, Math.floor(candidate.revision!)), updatedAt: Math.max(0, Math.floor(candidate.updatedAt!)), state: normalizeState(candidate.state, now) };
}

export function chooseNewerSave(local: SaveEnvelope, remote: SaveEnvelope): "local" | "remote" | "equal" {
  if (local.revision !== remote.revision) return local.revision > remote.revision ? "local" : "remote";
  if (local.updatedAt !== remote.updatedAt) return local.updatedAt > remote.updatedAt ? "local" : "remote";
  return "equal";
}

export function encodeSave(envelope: SaveEnvelope): string {
  const bytes = new TextEncoder().encode(JSON.stringify(envelope)), binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""), payload = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
  return `EC1.${payload}.${checksum(payload)}`;
}

export function decodeSave(code: string, now = Date.now()): SaveEnvelope | null {
  try {
    const [prefix, payload, digest] = code.trim().split(".");
    if (prefix !== "EC1" || !payload || digest !== checksum(payload)) return null;
    const padded = payload.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(payload.length / 4) * 4, "="), binary = atob(padded), bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return parseEnvelope(JSON.parse(new TextDecoder().decode(bytes)), now);
  } catch { return null; }
}

function checksum(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
