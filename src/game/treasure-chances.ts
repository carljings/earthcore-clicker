import { TREASURE_TIER_CHANCES } from "./content";
import type { GameState } from "./types";

export function treasureTierChances(state: GameState, rareBias = 0): number[] {
  const bias = Math.min(.34, rareBias + state.skills.archaeology * .018 + state.skills.rareMap * .025 + state.workers.archivist * .012);
  return [TREASURE_TIER_CHANCES[0] - bias, TREASURE_TIER_CHANCES[1], TREASURE_TIER_CHANCES[2] + bias * .65, TREASURE_TIER_CHANCES[3] + bias * .35];
}
