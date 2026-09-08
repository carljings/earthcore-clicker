import { LAYERS, RELIC_FRAGMENTS, TREASURES } from "./content";
import { blockHealth, getStats } from "./math";
import { getBlockDirtReward, MINING_PROGRESS_SHARE } from "./mining-income";
import { sampleBinomial } from "./random";
import { treasureTierChances } from "./treasure-chances";
import type { GameState, TreasureDefinition } from "./types";

interface Drop { item: TreasureDefinition; probability: number; }

// Number of the first successful block, using the inverse geometric CDF.
function firstSuccess(chance: number, random: () => number): number {
  if (chance <= 0) return Infinity;
  if (chance >= 1) return 1;
  return Math.floor(Math.log1p(-random()) / Math.log1p(-chance)) + 1;
}

function storeRepeatedDrops(state: GameState, drops: Drop[], blocks: number, mass: number, random: () => number): void {
  // Conditional multinomial sampling keeps one treasure at most per block.
  for (const { item, probability } of drops) {
    if (blocks <= 0) break;
    const count = sampleBinomial(blocks, Math.min(1, probability / mass), random);
    state.inventory[item.id] = Math.min(Number.MAX_SAFE_INTEGER, state.inventory[item.id] + count);
    blocks -= count; mass -= probability;
  }
}

/** Apply waiting-layer damage through the next collection change, then recalculate rewards. */
export function damageWaitingBlocks(state: GameState, availableDamage: number, random: () => number): number {
  const stats = getStats(state), layer = LAYERS[state.layerIndex];
  const health = Math.ceil(blockHealth(layer, layer.blocks - 1, state.runRules) * 1.25);
  const tiers = treasureTierChances(state), pool = TREASURES.filter((item) => item.minLayer === state.layerIndex);
  const drops = pool.map((item) => ({ item, probability: stats.findChance * tiers[item.tier - 1] / pool.filter((entry) => entry.tier === item.tier).length }));
  const storable = drops.filter(({ item }) => state.inventory[item.id] > 0 || stats.inventorySlotsUsed < stats.inventoryCapacity);
  const changes = storable.filter(({ item }) => state.inventory[item.id] === 0 || !state.discoveries.includes(item.id));
  const repeated = storable.filter((drop) => !changes.includes(drop));
  const changeChance = changes.reduce((sum, drop) => sum + drop.probability, 0);
  const relic = RELIC_FRAGMENTS.find((entry) => entry.layerIndex === state.layerIndex && !state.relicFragments.includes(entry.id));
  const treasureBlock = firstSuccess(changeChance, random);
  const relicBlock = relic ? firstSuccess(Math.min(1, .018 + state.workers.archivist * .006 + state.skills.archaeology * .008), random) : Infinity;
  const changeBlock = Math.min(treasureBlock, relicBlock);
  const changeDamage = state.blockHealth + (changeBlock - 1) * health;
  const changed = changeDamage <= availableDamage, damage = changed ? changeDamage : availableDamage;
  let blocks = changed ? changeBlock : 0, remainingHealth = changed ? health : state.blockHealth - damage;
  if (!changed && damage >= state.blockHealth) {
    // Keep a small partial block out of large-number subtraction.
    const remainder = damage % health, wholeBlocks = Math.round((damage - remainder) / health);
    const offset = remainder - state.blockHealth, extra = 1 + Math.floor(offset / health);
    blocks = wholeBlocks + extra; remainingHealth = extra * health - offset;
  }
  // Roundoff at an exact completion must not defer its final quarter-reward.
  if (!changed && remainingHealth <= health * Number.EPSILON * 4) { blocks += 1; remainingHealth = health; }
  state.dirt += getBlockDirtReward(state, stats) * (MINING_PROGRESS_SHARE * damage / health + (1 - MINING_PROGRESS_SHARE) * blocks);
  state.blockHealth = Math.max(Number.EPSILON, Math.min(Math.ceil(health * 1.2), remainingHealth));
  state.runStats.blocksBroken = Math.min(Number.MAX_SAFE_INTEGER, state.runStats.blocksBroken + blocks);
  state.sealedCaches = Math.min(Number.MAX_SAFE_INTEGER, state.sealedCaches + sampleBinomial(blocks, stats.cacheChance, random));
  storeRepeatedDrops(state, repeated, changed ? blocks - 1 : blocks, 1 - changeChance, random);
  if (changed) {
    if (treasureBlock === changeBlock) {
      let roll = random() * changeChance;
      const chosen = changes.find((drop) => (roll -= drop.probability) < 0) ?? changes[changes.length - 1];
      state.inventory[chosen.item.id] = Math.min(Number.MAX_SAFE_INTEGER, state.inventory[chosen.item.id] + 1);
      if (!state.discoveries.includes(chosen.item.id)) state.discoveries.push(chosen.item.id);
    } else storeRepeatedDrops(state, repeated, 1, 1 - changeChance, random);
    if (relic && relicBlock === changeBlock) state.relicFragments.push(relic.id);
  }
  return damage;
}
