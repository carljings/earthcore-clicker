import { EARTH_DEPTH_KM, LAYERS } from "./content";
import type { GameState, GameStats, Layer } from "./types";

export function costAtLevel(base: number, scale: number, level: number): number {
  return Math.ceil(base * Math.pow(scale, Math.max(0, level)));
}

export function totalBlocks(): number {
  return LAYERS.reduce((sum, layer) => sum + layer.blocks, 0);
}

export function blockHealth(layer: Layer, blockIndex: number): number {
  return Math.ceil(layer.baseHp * Math.pow(1.11, blockIndex));
}

export function maxDepthBeforeLayer(layerIndex: number): number {
  return LAYERS[Math.min(layerIndex, LAYERS.length - 1)].endKm;
}

export function getDepthKm(state: GameState): number {
  if (state.layerIndex >= LAYERS.length) return EARTH_DEPTH_KM;
  const layer = LAYERS[state.layerIndex];
  const localProgress = state.blockIndex / layer.blocks;
  return Math.round(layer.startKm + (layer.endKm - layer.startKm) * localProgress);
}

export function getStats(state: GameState): GameStats {
  const layer = LAYERS[Math.min(state.layerIndex, LAYERS.length - 1)];
  const deepBonus = state.layerIndex >= 2 ? 1 + state.devices.cooling * 0.18 : 1;
  const clickMultiplier = 1 + state.research.calibration * 0.15;
  const autoMultiplier = (1 + state.research.thermal * 0.18) * deepBonus;
  const comboMultiplier = 1 + Math.min(20, state.combo) * (0.018 + state.upgrades.resonance * 0.004);
  return {
    depthKm: getDepthKm(state),
    maxDepthKm: maxDepthBeforeLayer(state.layerIndex),
    blockMaxHealth: state.layerIndex >= LAYERS.length ? 0 : blockHealth(layer, state.blockIndex),
    clickDamage: (3 + state.upgrades.impact * 2) * clickMultiplier * comboMultiplier,
    autoDamage: (state.upgrades.rig * 1.2 + state.devices.drone * 2.5) * autoMultiplier,
    collectionMultiplier: 1 + state.upgrades.conveyor * 0.12 + state.devices.belt * 0.15,
    atCore: state.layerIndex >= LAYERS.length
  };
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (value < 1000) return Math.floor(value).toLocaleString("zh-CN");
  const units = ["K", "M", "B", "T"];
  let result = value;
  let unit = -1;
  while (result >= 1000 && unit < units.length - 1) {
    result /= 1000;
    unit += 1;
  }
  return `${result.toFixed(result >= 100 ? 0 : 1)}${units[unit]}`;
}
