import { DISCOVERY_NAMES, EVENT_NAMES, LAYERS } from "./content";
import { blockHealth } from "./math";
import type { GameState } from "./types";

export const SAVE_VERSION = 1;
const MAX_LEVEL = 10_000;

function level(value: unknown, maximum = MAX_LEVEL): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(maximum, Math.floor(value)))
    : 0;
}

export function createInitialState(now = Date.now()): GameState {
  return {
    version: SAVE_VERSION,
    dirt: 0,
    crystals: 0,
    samples: 0,
    coreData: 0,
    layerIndex: 0,
    blockIndex: 0,
    blockHealth: blockHealth(LAYERS[0], 0),
    combo: 0,
    upgrades: { impact: 0, resonance: 0, rig: 0, conveyor: 0 },
    devices: { drone: 0, belt: 0, cooling: 0 },
    research: { seismic: 0, thermal: 0, calibration: 0 },
    discoveries: [],
    activeEvent: null,
    eventSeconds: 0,
    coresReached: 0,
    lastSavedAt: now
  };
}

export function normalizeState(candidate: Partial<GameState>, now = Date.now()): GameState {
  const initial = createInitialState(now);
  if (candidate.version !== undefined && candidate.version !== SAVE_VERSION) return initial;
  const merged: GameState = {
    ...initial,
    ...candidate,
    upgrades: { ...initial.upgrades, ...candidate.upgrades },
    devices: { ...initial.devices, ...candidate.devices },
    research: { ...initial.research, ...candidate.research },
    discoveries: Array.isArray(candidate.discoveries)
      ? candidate.discoveries.filter((entry): entry is string => typeof entry === "string" && DISCOVERY_NAMES.includes(entry))
      : []
  };
  if (
    !Number.isFinite(merged.dirt) ||
    !Number.isFinite(merged.crystals) ||
    !Number.isFinite(merged.samples) ||
    !Number.isFinite(merged.coreData) ||
    !Number.isFinite(merged.layerIndex) ||
    !Number.isFinite(merged.blockIndex) ||
    !Number.isFinite(merged.combo) ||
    !Number.isFinite(merged.eventSeconds) ||
    !Number.isFinite(merged.coresReached) ||
    !Number.isFinite(merged.lastSavedAt)
  ) return initial;
  merged.dirt = Math.max(0, merged.dirt);
  merged.crystals = Math.max(0, merged.crystals);
  merged.samples = level(merged.samples, 1_000_000);
  merged.coreData = level(merged.coreData, 1_000_000);
  merged.layerIndex = level(merged.layerIndex, LAYERS.length);
  merged.blockIndex = level(merged.blockIndex);
  merged.combo = Math.max(0, Math.min(30, merged.combo));
  merged.eventSeconds = Math.max(0, Math.min(60, merged.eventSeconds));
  merged.coresReached = level(merged.coresReached, 1_000_000);
  merged.lastSavedAt = Math.max(0, Math.floor(merged.lastSavedAt));
  merged.activeEvent = EVENT_NAMES.includes(merged.activeEvent as (typeof EVENT_NAMES)[number]) ? merged.activeEvent : null;
  merged.upgrades = {
    impact: level(merged.upgrades.impact),
    resonance: level(merged.upgrades.resonance),
    rig: level(merged.upgrades.rig),
    conveyor: level(merged.upgrades.conveyor)
  };
  merged.devices = {
    drone: level(merged.devices.drone),
    belt: level(merged.devices.belt),
    cooling: level(merged.devices.cooling)
  };
  merged.research = {
    seismic: level(merged.research.seismic, 1),
    thermal: level(merged.research.thermal, 1),
    calibration: level(merged.research.calibration, 1)
  };
  if (merged.layerIndex < LAYERS.length) {
    merged.blockIndex = Math.min(LAYERS[merged.layerIndex].blocks - 1, merged.blockIndex);
    const maximumHealth = blockHealth(LAYERS[merged.layerIndex], merged.blockIndex);
    merged.blockHealth = Math.max(0, Number.isFinite(merged.blockHealth) ? Math.min(maximumHealth, merged.blockHealth) : maximumHealth);
  } else {
    merged.blockHealth = 0;
  }
  return merged;
}
