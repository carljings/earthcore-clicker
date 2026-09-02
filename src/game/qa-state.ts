import { createInitialState } from "./state";
import type { GameState } from "./types";

export function createQaState(stage: string | null, now = Date.now()): GameState | null {
  if (stage !== "late") return null;
  const state = createInitialState(now);
  state.dirt = 90_000; state.layerIndex = 5; state.blockIndex = 20; state.blockHealth = 8_000; state.combo = 25;
  Object.assign(state.tools, { striker: 4, resonator: 3, scanner: 2, breaker: 2, capacitor: 1, extractor: 1 });
  Object.assign(state.workers, { crawler: 3, sporeling: 4, golem: 2, rootkeeper: 2, badger: 2, hauler: 2, surveyor: 1, engineer: 1, archivist: 1 });
  state.runStats = { blocksBroken: 110, itemsSold: 0, purchases: 24, cachesOpened: 0, layersCleared: 5, commandsUsed: 0 };
  state.badges = ["firstDig", "toolRack", "crewFormed", "deepDiver"];
  state.relicFragments = ["surfaceRelic", "sedimentRelic", "mantleRelic", "transitionRelic", "lowerMantleRelic"];
  return state;
}
