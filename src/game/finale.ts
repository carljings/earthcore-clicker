import { LAYERS } from "./content";
import { emptyTerrain } from "./terrain";
import type { GameState } from "./types";

export function isFinaleExtraction(state: Pick<GameState, "layerIndex" | "awaitingDescent">): boolean {
  return state.layerIndex === LAYERS.length - 1 && state.awaitingDescent;
}

export function hasWon(state: Pick<GameState, "layerIndex" | "skills">): boolean {
  return state.layerIndex >= LAYERS.length && state.skills.coreMastery > 0;
}

export function completeExpedition(state: GameState): boolean {
  if (!isFinaleExtraction(state) || state.skills.coreMastery <= 0) return false;
  state.layerIndex = LAYERS.length; state.blockIndex = 0; state.blockHealth = 0; state.awaitingDescent = false;
  emptyTerrain(state); return true;
}
