import { DISCOVERY_NAMES, EVENT_NAMES, LAYERS } from "./content";
import { blockHealth, getStats } from "./math";
import { createInitialState } from "./state";
import type { GameState } from "./types";

export function dealDamage(state: GameState, amount: number, isManual = false): number {
  if (state.layerIndex >= LAYERS.length || amount <= 0 || !Number.isFinite(amount)) return 0;
  const eventMultiplier = state.activeEvent === "磁暴前兆" && isManual ? 2 : 1;
  let remaining = amount * eventMultiplier;
  let dealt = 0;
  while (remaining > 0 && state.layerIndex < LAYERS.length) {
    const hit = Math.min(state.blockHealth, remaining);
    state.blockHealth -= hit;
    remaining -= hit;
    dealt += hit;
    if (state.blockHealth <= 0) advanceBlock(state);
  }
  if (isManual) state.combo = Math.min(30, state.combo + 1);
  return dealt;
}

export function manualDrill(state: GameState): number {
  return dealDamage(state, getStats(state).clickDamage, true);
}

export function advanceTime(state: GameState, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  state.combo = Math.max(0, state.combo - seconds * 0.8);
  state.eventSeconds = Math.max(0, state.eventSeconds - seconds);
  if (state.eventSeconds === 0) state.activeEvent = null;
  const damage = getStats(state).autoDamage * seconds;
  dealDamage(state, damage);
}

function advanceBlock(state: GameState): void {
  const layer = LAYERS[state.layerIndex];
  const stats = getStats(state);
  const eventCollection = state.activeEvent === "化石囊" ? 1.4 : 1;
  state.dirt += Math.round(layer.dirt * stats.collectionMultiplier * eventCollection);
  state.crystals += Math.round(layer.crystals * stats.collectionMultiplier * eventCollection);
  state.blockIndex += 1;
  state.combo = Math.max(0, state.combo - 2);
  if (state.blockIndex < layer.blocks) {
    state.blockHealth = blockHealth(layer, state.blockIndex);
    return;
  }
  state.layerIndex += 1;
  state.blockIndex = 0;
  if (state.layerIndex >= LAYERS.length) {
    state.blockHealth = 0;
    return;
  }
  const discovery = DISCOVERY_NAMES[Math.min(state.layerIndex - 1, DISCOVERY_NAMES.length - 1)];
  if (discovery && !state.discoveries.includes(discovery)) {
    state.discoveries.push(discovery);
    state.samples += 1 + state.research.seismic;
  }
  state.activeEvent = EVENT_NAMES[(state.layerIndex - 1) % EVENT_NAMES.length];
  state.eventSeconds = 12;
  state.blockHealth = blockHealth(LAYERS[state.layerIndex], 0);
}

export function estimateOffline(state: GameState, seconds: number): { seconds: number; dirt: number; crystals: number } {
  const capped = Math.max(0, Math.min(8 * 60 * 60, Math.floor(seconds)));
  if (capped === 0 || getStats(state).autoDamage <= 0 || state.layerIndex >= LAYERS.length) return { seconds: capped, dirt: 0, crystals: 0 };
  const beforeDirt = state.dirt;
  const beforeCrystals = state.crystals;
  // The one-block-per-loop cap makes corrupt clock values unable to lock the UI.
  let remaining = capped;
  let guard = 600;
  while (remaining > 0 && state.layerIndex < LAYERS.length && guard > 0) {
    const autoDamage = Math.max(0.01, getStats(state).autoDamage);
    const toBreak = state.blockHealth / autoDamage;
    const slice = Math.min(remaining, Math.max(0.001, toBreak));
    advanceTime(state, slice);
    remaining -= slice;
    guard -= 1;
  }
  return { seconds: capped, dirt: state.dirt - beforeDirt, crystals: state.crystals - beforeCrystals };
}

export function prestige(state: GameState, now = Date.now()): GameState | null {
  if (state.layerIndex < LAYERS.length) return null;
  const earned = Math.max(1, Math.floor(state.samples / 2) + 1);
  const next = createInitialState(now);
  next.coreData = state.coreData + earned;
  next.research = { ...state.research };
  next.discoveries = [...state.discoveries];
  next.coresReached = state.coresReached + 1;
  return next;
}
