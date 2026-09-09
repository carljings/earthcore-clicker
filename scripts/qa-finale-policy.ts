import { canPurchase, claimContract, getPurchaseLevel, purchase, unlockBadges } from '../src/game/actions';
import { CONTRACTS, LAYERS, SKILLS, TOOLS, WORKERS } from '../src/game/content';
import { costAtLevel, getStats } from '../src/game/math';
import { advanceTime, descend, manualDrill, openCache, sellAll } from '../src/game/simulation';
import { createInitialState, normalizeState } from '../src/game/state';
import type { GameState, PurchaseId, SkillId, ToolId, WorkerId } from '../src/game/types';

export const profiles = [
  { name: 'relaxed', cps: .8, decision: 20, utilization: .65 },
  { name: 'active', cps: 2, decision: 10, utilization: .85 },
  { name: 'continuous', cps: 4.17, decision: 3, utilization: 1 }
] as const;
type Profile = typeof profiles[number];
const purchases = [...TOOLS, ...WORKERS, ...SKILLS];
const unlocks: Partial<Record<PurchaseId, number>> = { scanner: 1, breaker: 2, capacitor: 3, extractor: 4, hauler: 1, badger: 2, surveyor: 2, golem: 3, engineer: 3, rootkeeper: 4, archivist: 4 };
const toolPower = (state: GameState) => state.tools.extractor ? 3.2 : state.tools.capacitor ? 2.7 : state.tools.breaker ? 2.35 : state.tools.scanner ? 1.9 : state.tools.resonator ? 1.55 : 1;
const won = (state: GameState) => state.layerIndex >= LAYERS.length && state.skills.coreMastery > 0;

export function requiredFinaleSkills(): Partial<Record<SkillId, number>> {
  const levels: Partial<Record<SkillId, number>> = {};
  function visit(id: SkillId, level: number) {
    if ((levels[id] ?? 0) >= level) return;
    levels[id] = level;
    const skill = SKILLS.find((entry) => entry.id === id)!;
    for (const requirement of !skill.requires ? [] : Array.isArray(skill.requires) ? skill.requires : [skill.requires]) visit(requirement.id, requirement.level);
  }
  visit('coreMastery', 1);
  return levels;
}

function addLevel(state: GameState, id: PurchaseId, amount: number) {
  if (id in state.tools) state.tools[id as ToolId] += amount;
  else if (id in state.workers) state.workers[id as WorkerId] += amount;
  else state.skills[id as SkillId] += amount;
}

// This is the existing pacing model's purchase policy, evaluated on an isolated state.
export function choosePurchase(state: GameState, profile: Profile) {
  const before = getStats(state), output = before.clickDamage * profile.cps * toolPower(state) + before.autoDamage * profile.utilization;
  let best: typeof purchases[number] | null = null, bestScore = -1;
  for (const item of purchases) {
    if (state.layerIndex < (unlocks[item.id] ?? 0) || !canPurchase(state, item.id)) continue;
    const price = costAtLevel(item.baseCost, item.scale, getPurchaseLevel(state, item.id));
    addLevel(state, item.id, 1);
    const after = getStats(state), nextOutput = after.clickDamage * profile.cps * toolPower(state) + after.autoDamage * profile.utilization;
    addLevel(state, item.id, -1);
    const gain = nextOutput / Math.max(1, output) - 1 + .35 * (after.dirtMultiplier / before.dirtMultiplier - 1) + .15 * (after.saleMultiplier / before.saleMultiplier - 1) + .1 * (after.findChance - before.findChance) + .005;
    if (gain / price > bestScore) { best = item; bestScore = gain / price; }
  }
  return best;
}

// Once earthSong is owned, a UI driver can reserve income for the remaining 10B target.
export function chooseFinaleGoal(state: GameState) {
  const required = requiredFinaleSkills();
  return SKILLS.filter((skill) => {
    if (getPurchaseLevel(state, skill.id) >= (required[skill.id as SkillId] ?? 0)) return false;
    const requirements = !skill.requires ? [] : Array.isArray(skill.requires) ? skill.requires : [skill.requires];
    return requirements.every((entry) => state.skills[entry.id] >= entry.level) && state.coresReached >= (skill.minCores ?? 0);
  }).sort((left, right) => costAtLevel(left.baseCost, left.scale, getPurchaseLevel(state, left.id)) - costAtLevel(right.baseCost, right.scale, getPurchaseLevel(state, right.id)))[0] ?? null;
}

interface ModelOptions { profile?: Profile; seed?: number; initialState?: GameState; stopAtCore?: boolean; maxSeconds?: number; saveForFinale?: boolean; }

export function runFinaleModel(options: ModelOptions = {}) {
  const profile = options.profile ?? profiles[1], seed = options.seed ?? 1;
  const state = options.initialState ? normalizeState(structuredClone(options.initialState), 0) : createInitialState(0);
  const startingState = structuredClone(state), initialBalance = state.dirt;
  let rng = seed, clicks = 0, awaitingSince = -1, finaleSeconds: number | null = null, peakBalance = state.dirt, totalSpent = 0;
  const random = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };
  const reached = new Set<number>(), thresholds = [1e6, 1e7, 5e7, 1e8, 5e8, 1e9, 5e9, 1e10];
  const income = { manual: 0, automatic: 0, badges: 0, contracts: 0, sales: 0, caches: 0 };
  const cashNodes: { second: number; kind: string; balance: number; value?: number; layer: number }[] = [];
  const ledger: { second: number; id: PurchaseId; levelBefore: number; cost: number; balanceBefore: number; balanceAfter: number; prerequisites: { id: SkillId; required: number; owned: number }[] }[] = [];
  function observe(second: number) {
    peakBalance = Math.max(peakBalance, state.dirt);
    if (!Number.isFinite(state.dirt) || state.dirt < 0) throw new Error(`Invalid wallet at ${second}`);
    for (const value of thresholds) if (state.dirt >= value && !reached.has(value)) {
      reached.add(value); cashNodes.push({ second, kind: 'threshold', value, balance: state.dirt, layer: state.layerIndex });
    }
  }
  function earn(second: number, kind: keyof typeof income, action: () => unknown) {
    const before = state.dirt; action(); income[kind] += state.dirt - before; observe(second);
    if ((kind === 'sales' || kind === 'caches') && state.dirt !== before) cashNodes.push({ second, kind, value: state.dirt - before, balance: state.dirt, layer: state.layerIndex });
  }
  function finish(second: number) {
    cashNodes.push({ second, kind: 'end', balance: state.dirt, layer: state.layerIndex });
    const totalEarned = Object.values(income).reduce((sum, value) => sum + value, 0);
    const accountingError = initialBalance + totalEarned - totalSpent - state.dirt;
    if (Math.abs(accountingError) > Math.max(.01, totalEarned * 1e-10)) throw new Error(`Wallet does not reconcile: ${accountingError}`);
    return { profile: profile.name, seed, completed: won(state), reachedCore: state.layerIndex >= LAYERS.length, minutes: second / 60, finaleSeconds, initialBalance, peakBalance, totalSpent, totalEarned, income, accountingError, cashNodes, ledger, startingState, state };
  }
  for (let second = 0; second <= (options.maxSeconds ?? 14400); second++) {
    if (state.layerIndex === LAYERS.length - 1 && state.awaitingDescent && finaleSeconds === null) finaleSeconds = second;
    if (won(state) || (options.stopAtCore && state.layerIndex >= LAYERS.length)) return finish(second);
    if (second % 60 === 0) cashNodes.push({ second, kind: 'minute', balance: state.dirt, layer: state.layerIndex });
    if (state.awaitingDescent && state.layerIndex < LAYERS.length - 1) {
      if (awaitingSince < 0) awaitingSince = second;
      if (second - awaitingSince >= 5) { descend(state); awaitingSince = -1; cashNodes.push({ second, kind: 'descent', balance: state.dirt, layer: state.layerIndex }); }
    }
    let tiles = state.terrain.flatMap((tile, index) => tile.stage < 4 ? [index] : []);
    if (!tiles.length) tiles = [0];
    clicks += profile.cps;
    while (clicks >= 1) {
      const aim = random() < .15 ? getStats(state).precisionMultiplier : 1;
      earn(second, 'manual', () => manualDrill(state, random, toolPower(state) * aim, tiles[Math.floor(random() * tiles.length)])); clicks--;
    }
    const direct = state.workers.crawler + state.workers.sporeling + state.workers.golem + state.workers.badger, count = Math.max(1, Math.min(4, direct));
    earn(second, 'automatic', () => advanceTime(state, 1, random, Array.from({ length: count }, (_, index) => ({ tileIndex: tiles[(Math.floor(random() * tiles.length) + index) % tiles.length], weight: profile.utilization / count, x: .5, y: .5 }))));
    earn(second, 'badges', () => unlockBadges(state));
    earn(second, 'contracts', () => { for (const contract of CONTRACTS) claimContract(state, contract.id); });
    if (second % 30 === 0) earn(second, 'sales', () => sellAll(state));
    if (second % 20 === 0 && state.sealedCaches) earn(second, 'caches', () => openCache(state, second % 60 === 0 ? 'wealth' : second % 60 === 20 ? 'power' : 'survey', random));
    if (second % profile.decision !== 0) continue;
    for (let count = 0; count < 8; count++) {
      const item = options.saveForFinale && state.skills.earthSong > 0 ? chooseFinaleGoal(state) : choosePurchase(state, profile);
      if (!item || !canPurchase(state, item.id)) break;
      const requirements = !item.requires ? [] : Array.isArray(item.requires) ? item.requires : [item.requires];
      const prerequisites = requirements.map(({ id, level }) => ({ id, required: level, owned: state.skills[id] }));
      const levelBefore = getPurchaseLevel(state, item.id), cost = costAtLevel(item.baseCost, item.scale, levelBefore), balanceBefore = state.dirt;
      if (balanceBefore < cost || prerequisites.some((entry) => entry.owned < entry.required) || state.coresReached < (item.minCores ?? 0)) throw new Error(`Illegal purchase ${item.id}`);
      if (!purchase(state, item.id) || getPurchaseLevel(state, item.id) !== levelBefore + 1 || state.dirt !== balanceBefore - cost) throw new Error(`Incorrect payment ${item.id}`);
      totalSpent += cost; ledger.push({ second, id: item.id, levelBefore, cost, balanceBefore, balanceAfter: state.dirt, prerequisites });
      observe(second); if (won(state)) return finish(second);
    }
  }
  return finish(options.maxSeconds ?? 14400);
}
