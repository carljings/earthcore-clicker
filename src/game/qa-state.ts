import { createInitialState } from "./state";
import { TERRAIN_STAGE_HEALTH } from "./terrain";
import type { GameState } from "./types";

export function createQaState(stage: string | null, now = Date.now()): GameState | null {
  if (stage === "fresh") return createInitialState(now);
  if (stage !== "late") return null;
  const state = createInitialState(now);
  state.dirt = 90_000; state.layerIndex = 5; state.blockIndex = 20; state.blockHealth = 8_000; state.combo = 25;
  Object.assign(state.tools, { striker: 4, resonator: 3, scanner: 2, breaker: 2, capacitor: 1, extractor: 1 });
  Object.assign(state.workers, { crawler: 3, sporeling: 4, golem: 2, rootkeeper: 2, badger: 2, hauler: 2, surveyor: 1, engineer: 1, archivist: 1 });
  state.runStats = { blocksBroken: 110, itemsSold: 0, purchases: 24, cachesOpened: 0, layersCleared: 5, commandsUsed: 0 };
  state.badges = ["firstDig", "toolRack", "crewFormed", "deepDiver"];
  state.relicFragments = ["surfaceRelic", "sedimentRelic", "mantleRelic", "transitionRelic", "lowerMantleRelic"];
  const stages = [0, 1, 2, 3, 4] as const;
  state.terrain = state.terrain.map((_tile, index) => { const stage = stages[Math.min(4, Math.floor(index / 28))]; return { stage, health: stage === 4 ? 0 : Math.max(1, Math.round(TERRAIN_STAGE_HEALTH[stage] * (.2 + index % 5 * .16))) }; });
  return state;
}
