import { describe, expect, it } from 'vitest';
import { runFinaleModel, requiredFinaleSkills } from '../../scripts/qa-finale-policy';
import { hasWon } from './finale';
import { costAtLevel, getLayerDirt } from './math';
import { createInitialState } from './state';
import { SKILLS } from './content';

describe('spendable ten-billion finale economy', () => {
  it.each([1, 2] as const)('keeps early-layer income stable and supplies a billion-scale inner-core economy under rules %s', (runRules) => {
    const state = createInitialState(0); state.runRules = runRules;
    expect(getLayerDirt(state)).toBe(8);
    state.layerIndex = 5; expect(getLayerDirt(state)).toBe(runRules === 2 ? 10200 : 3400);
    state.layerIndex = 6; expect(getLayerDirt(state)).toBe(runRules === 2 ? 1296000 : 432000);
  });

  it('funds every prerequisite and pays ten billion from the wallet in a normal-speed first expedition', () => {
    const result = runFinaleModel();
    expect(result.startingState.dirt).toBe(0); expect(result.startingState.coresReached).toBe(0);
    expect(result.completed).toBe(true); expect(hasWon(result.state)).toBe(true); expect(result.state.skills.coreMastery).toBe(1);
    expect(result.minutes).toBeGreaterThan(45); expect(result.minutes).toBeLessThan(85);
    expect(result.peakBalance).toBeGreaterThanOrEqual(1e10);
    const finalPurchase = result.ledger.find((entry) => entry.id === 'coreMastery')!;
    expect(finalPurchase).toBeDefined(); expect(finalPurchase.cost).toBe(1e10);
    expect(finalPurchase.balanceBefore).toBeGreaterThanOrEqual(1e10);
    expect(finalPurchase.balanceAfter).toBe(finalPurchase.balanceBefore - 1e10);
    for (const [id, level] of Object.entries(requiredFinaleSkills())) {
      expect(result.ledger.filter((entry) => entry.id === id).length).toBeGreaterThanOrEqual(level);
    }
    for (const purchase of result.ledger) {
      expect(purchase.prerequisites.every((entry) => entry.owned >= entry.required)).toBe(true);
      expect(purchase.balanceAfter).toBe(purchase.balanceBefore - purchase.cost);
    }
    const minimumCost = Object.entries(requiredFinaleSkills()).reduce((sum, [id, level]) => {
      const skill = SKILLS.find((entry) => entry.id === id)!;
      return sum + Array.from({ length: level }, (_, index) => costAtLevel(skill.baseCost, skill.scale, index)).reduce((total, cost) => total + cost, 0);
    }, 0);
    expect(minimumCost).toBe(12575807270); expect(result.totalSpent).toBeGreaterThanOrEqual(minimumCost);
    expect(Math.abs(result.accountingError)).toBeLessThan(.01);
  }, 15000);
});
