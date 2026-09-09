import { describe, expect, it } from "vitest";
import { activateFieldCommand, fieldCommandCost } from "../game/actions";
import { FIELD_COMMANDS, SKILLS } from "../game/content";
import { getStats } from "../game/math";
import { createInitialState } from "../game/state";
import type { GameState, GameStats, SkillId, WorkerId } from "../game/types";
import { describeSkillUpgrade } from "./skill-effects";

type Explanation = ReturnType<typeof describeSkillUpgrade>;

function activeState(): GameState {
  const state = createInitialState(1234);
  Object.assign(state.tools, { striker: 2, resonator: 1, scanner: 1, breaker: 1, capacitor: 1, extractor: 1 });
  Object.assign(state.workers, { crawler: 2, sporeling: 1, golem: 1, rootkeeper: 1, badger: 1, hauler: 1, surveyor: 1, engineer: 1, archivist: 1 });
  Object.assign(state.research, { drive: 1, automation: 1, geology: 1 });
  state.combo = 21;
  state.relicFragments = ["surfaceRelic"];
  state.discoveries = ["amber", "rootIdol"];
  state.equipped = ["amber"];
  state.boosts = { damage: 7, yield: 11, find: 13 };
  return state;
}

function upgraded(state: GameState, id: SkillId): GameState {
  const next = structuredClone(state);
  next.skills[id] += 1;
  return next;
}

const displayed = (value: number) => Number(value.toLocaleString("zh-CN", { maximumFractionDigits: 2 }).replaceAll(",", ""));

function pair(line: string): number[] {
  const [before, after] = line.split("→");
  expect(after, line).toBeDefined();
  const numbers = (value: string) => [...value.matchAll(/\d[\d,]*(?:\.\d+)?/gu)].map((match) => Number(match[0].replaceAll(",", "")));
  const left = numbers(before), right = numbers(after);
  expect(left.length, line).toBeGreaterThan(0);
  expect(right.length, line).toBeGreaterThan(0);
  return [left.at(-1)!, right[0]];
}

function expectMetric(effect: Explanation, label: string, before: number, after: number, percent = false): void {
  const line = effect.lines.find((entry) => entry.includes(label));
  expect(line, `${label}: ${effect.lines.join(" / ")}`).toBeDefined();
  expect(pair(line!.slice(line!.indexOf(label)))).toEqual([displayed(before * (percent ? 100 : 1)), displayed(after * (percent ? 100 : 1))]);
  if (percent) expect(line).toContain("%");
}

function expectHonestCurrentMetrics(effect: Explanation, before: GameStats, after: GameStats): void {
  for (const [label, key] of [["手动破岩", "clickDamage"], ["自动破岩", "autoDamage"], ["产土系数", "dirtMultiplier"]] as const) {
    if (effect.lines.some((line) => line.includes(label))) expectMetric(effect, label, before[key], after[key]);
  }
}

describe("skill upgrade explanations", () => {
  it.each(SKILLS)("explains $id in empty and active sites without changing the save", (skill) => {
    for (const state of [createInitialState(1234), activeState()]) {
      const before = structuredClone(state);
      const effect = describeSkillUpgrade(state, skill.id as SkillId);
      expect(effect.lines.length).toBeLessThanOrEqual(3);
      expect([...effect.lines, effect.note].join("").trim().length).toBeGreaterThan(0);
      expect([...effect.lines, effect.note, ...effect.nextUnlocks].join(" ")).not.toMatch(/NaN|Infinity|undefined/u);
      expect(effect.lines.every((line) => line.trim().length > 0)).toBe(true);
      expect(effect.maxed).toBe(false);
      expect(typeof effect.immediate).toBe("boolean");
      expect(state).toEqual(before);
    }
  });

  it.each([
    ["force", "手动破岩", "clickDamage", false],
    ["crew", "自动破岩", "autoDamage", false],
    ["logistics", "产土系数", "dirtMultiplier", false],
    ["fortune", "宝物发现率", "findChance", true],
    ["cacheHunting", "容器发现率", "cacheChance", true],
    ["critical", "暴击率", "critChance", true],
    ["faultBurst", "暴击倍率", "criticalMultiplier", false],
    ["steadyHands", "精准倍率", "precisionMultiplier", false],
    ["appraisal", "出售系数", "saleMultiplier", false],
    ["appraisal", "背包容量", "inventoryCapacity", false]
  ] as const)("reports the actual %s upgrade's %s before and after", (id, label, key, percent) => {
    for (const rules of [1, 2] as const) {
      const state = activeState(); state.runRules = rules;
      state.skills[id] = 1;
      const effect = describeSkillUpgrade(state, id);
      expectMetric(effect, label, getStats(state)[key], getStats(upgraded(state, id))[key], percent);
    }
  });

  it("reports an immediate effect independently of whether the player can afford it", () => {
    const state = createInitialState(); state.dirt = 0;
    expect(describeSkillUpgrade(state, "force").immediate).toBe(true);
    const effect = describeSkillUpgrade(state, "earthbreaker");
    expect(effect.immediate).toBe(true);
    expectMetric(effect, "手动破岩", getStats(state).clickDamage, getStats(upgraded(state, "earthbreaker")).clickDamage);
  });

  it.each([
    ["sporeTraining", "sporeling", "孢子"],
    ["golemAssembly", "golem", "土偶"],
    ["badgerBond", "badger", "岩獾"],
    ["rootChorus", "rootkeeper", "根脉"]
  ] as const)("does not invent workers to make %s immediately productive", (id: SkillId, worker: WorkerId, keyword: string) => {
    const state = createInitialState(); state.workers.crawler = 1;
    const effect = describeSkillUpgrade(state, id);
    expect(effect.immediate).toBe(false);
    expect(effect.note).toContain(keyword);
    expectHonestCurrentMetrics(effect, getStats(state), getStats(upgraded(state, id)));
    expect(state.workers[worker]).toBe(0);
    state.workers[worker] = 1;
    const active = describeSkillUpgrade(state, id);
    expect(active.immediate).toBe(true);
    expectMetric(active, "自动破岩", getStats(state).autoDamage, getStats(upgraded(state, id)).autoDamage);
  });

  it("does not turn a lone rootkeeper into a digging worker", () => {
    const state = createInitialState(); state.workers.rootkeeper = 1;
    const effect = describeSkillUpgrade(state, "rootChorus");
    expect(effect.immediate).toBe(false);
    expectHonestCurrentMetrics(effect, getStats(state), getStats(upgraded(state, "rootChorus")));
    expect(getStats(state).autoDamage).toBe(0);
  });

  it("keeps global automation bonuses conditional until a digging worker joins", () => {
    const state = createInitialState();
    for (const id of ["crew", "toolNetwork", "coordination", "maintenance", "routePlanning", "nightShift", "autonomousSite"] as const) {
      const effect = describeSkillUpgrade(state, id);
      expect(effect.immediate, id).toBe(false);
      expectHonestCurrentMetrics(effect, getStats(state), getStats(upgraded(state, id)));
    }
  });

  it.each(["combo", "shovelArc", "comboGuard"] as const)("keeps %s conditional at zero combo", (id) => {
    const state = activeState(); state.combo = 0;
    const effect = describeSkillUpgrade(state, id);
    expect(effect.immediate).toBe(false);
    expect(effect.note).toContain("连击");
    expectHonestCurrentMetrics(effect, getStats(state), getStats(upgraded(state, id)));
    state.combo = 5;
    expect(describeSkillUpgrade(state, id).immediate).toBe(true);
  });

  it("applies overdrive at 18 combo, without predicting a hit at 17.99", () => {
    const state = activeState(); state.combo = 17.99;
    const inactive = describeSkillUpgrade(state, "overdrive");
    expect(inactive.immediate).toBe(false);
    expect(inactive.note).toMatch(/18/u);
    expectHonestCurrentMetrics(inactive, getStats(state), getStats(upgraded(state, "overdrive")));
    state.combo = 18;
    const active = describeSkillUpgrade(state, "overdrive");
    expect(active.immediate).toBe(true);
    expectMetric(active, "手动破岩", getStats(state).clickDamage, getStats(upgraded(state, "overdrive")).clickDamage);
  });

  it("does not invent a relic for relic lore and uses the owned fragment's real gains", () => {
    const state = activeState(); state.relicFragments = [];
    const inactive = describeSkillUpgrade(state, "relicLore");
    expect(inactive.immediate).toBe(false);
    expect(inactive.note).toMatch(/遗迹|拼片/u);
    expectHonestCurrentMetrics(inactive, getStats(state), getStats(upgraded(state, "relicLore")));
    state.relicFragments = ["surfaceRelic"];
    const active = describeSkillUpgrade(state, "relicLore");
    expect(active.immediate).toBe(true);
    expectHonestCurrentMetrics(active, getStats(state), getStats(upgraded(state, "relicLore")));
  });

  it.each([
    ["fortune", "宝物发现率", "findChance", .92],
    ["cacheHunting", "容器发现率", "cacheChance", .62],
    ["critical", "暴击率", "critChance", .65]
  ] as const)("explains the probability cap for %s without a fictitious increase", (id, label, key, cap) => {
    const state = createInitialState(); state.tools.scanner = 50; state.tools.breaker = 30; state.workers.archivist = 60;
    expect(getStats(state)[key]).toBe(cap);
    const effect = describeSkillUpgrade(state, id);
    expect(effect.immediate).toBe(false);
    expect([...effect.lines, effect.note].join(" ")).toMatch(/上限|封顶/u);
    if (effect.lines.some((line) => line.includes(label))) expectMetric(effect, label, cap, cap, true);
  });

  it("keeps deep vault's real backpack gain when container probability has capped", () => {
    const state = createInitialState(); state.workers.archivist = 60;
    const effect = describeSkillUpgrade(state, "deepVault");
    expect(effect.immediate).toBe(true);
    expectMetric(effect, "背包容量", getStats(state).inventoryCapacity, getStats(upgraded(state, "deepVault")).inventoryCapacity);
    if (effect.lines.some((line) => line.includes("容器发现率"))) expectMetric(effect, "容器发现率", .62, .62, true);
  });

  it("uses each command's actual rounded current-layer cost for reserve", () => {
    const state = activeState(); state.layerIndex = 3; state.skills.commandReserve = 2;
    const next = upgraded(state, "commandReserve"), effect = describeSkillUpgrade(state, "commandReserve");
    for (const command of FIELD_COMMANDS) expectMetric(effect, command.name, fieldCommandCost(state, command.id), fieldCommandCost(next, command.id));
  });

  it.each(["timeDilation", "echoCast"] as const)("shows %s duration for the next activation and leaves running boosts intact", (id) => {
    const state = activeState(); state.skills.timeDilation = 1; state.skills.echoCast = 1;
    const before = structuredClone(state), next = upgraded(state, id), effect = describeSkillUpgrade(state, id);
    expect(effect.note).toMatch(/下次|下一次|后续|新指令/u);
    expect(state).toEqual(before);
    for (const command of FIELD_COMMANDS) {
      const currentActivation = structuredClone(state), nextActivation = structuredClone(next);
      for (const candidate of [currentActivation, nextActivation]) {
        candidate.boosts[command.boost] = 0;
        candidate.dirt = 1e12;
        expect(activateFieldCommand(candidate, command.id)).toBe(true);
      }
      expectMetric(effect, command.name, currentActivation.boosts[command.boost], nextActivation.boosts[command.boost]);
    }
  });

  it("does not activate a boost to make command amplifier appear immediate", () => {
    const state = activeState(); state.boosts = { damage: 0, yield: 0, find: 0 };
    const effect = describeSkillUpgrade(state, "commandAmplifier");
    expect(effect.immediate).toBe(false);
    expect(effect.note).toMatch(/指令|强化/u);
    expectHonestCurrentMetrics(effect, getStats(state), getStats(upgraded(state, "commandAmplifier")));
    expect(state.boosts).toEqual({ damage: 0, yield: 0, find: 0 });
    state.boosts.damage = 1;
    const active = describeSkillUpgrade(state, "commandAmplifier");
    expect(active.immediate).toBe(true);
    expectHonestCurrentMetrics(active, getStats(state), getStats(upgraded(state, "commandAmplifier")));
  });

  it("shows capped future find buffs without implying an extra reward or activating them", () => {
    const state = createInitialState();
    Object.assign(state.skills, { fortune: 2, eventCompass: 2, prospectorSpell: 2, deepCatalogue: 1, commandAmplifier: 1 });
    const before = structuredClone(state), effect = describeSkillUpgrade(state, "commandAmplifier");
    expectMetric(effect, "下次强化后宝物发现率", .92, .92, true);
    expect(effect.note).toContain("下次寻宝强化已封顶 92%");
    expect(effect.immediate).toBe(false);
    expect(state).toEqual(before);
  });

  it("keeps post-core sale and capacity upgrades effective while digging is finished", () => {
    const state = activeState(); state.layerIndex = 7;
    expect(describeSkillUpgrade(state, "market").immediate).toBe(true);
    expect(describeSkillUpgrade(state, "appraisal").immediate).toBe(true);
    expect(describeSkillUpgrade(state, "deepVault").immediate).toBe(true);
    expect(describeSkillUpgrade(state, "force").immediate).toBe(false);
    expect(describeSkillUpgrade(state, "market").note).toContain("仍可出售与开箱");
  });

  it("stops every maxed skill's preview instead of projecting an extra level", () => {
    for (const skill of SKILLS) {
      const state = activeState(); state.skills[skill.id as SkillId] = skill.maxLevel!;
      const before = structuredClone(state), effect = describeSkillUpgrade(state, skill.id as SkillId);
      expect(effect.maxed, skill.id).toBe(true);
      expect(effect.immediate, skill.id).toBe(false);
      expect(effect.nextUnlocks, skill.id).toEqual([]);
      for (const line of effect.lines.filter((entry) => entry.includes("→"))) {
        const [current, next] = pair(line);
        expect(next, `${skill.id}: ${line}`).toBe(current);
      }
      expect(state).toEqual(before);
    }
  });

  it("lists only newly satisfied branches at the exact force threshold", () => {
    const state = createInitialState();
    expect(describeSkillUpgrade(state, "force").nextUnlocks).toEqual([]);
    state.skills.force = 1;
    expect(new Set(describeSkillUpgrade(state, "force").nextUnlocks)).toEqual(new Set(["节奏握柄", "惯性回授"]));
    state.skills.force = 2;
    expect(describeSkillUpgrade(state, "force").nextUnlocks).toEqual([]);
  });

  it("requires every prerequisite before promising a capstone unlock", () => {
    const state = createInitialState(); state.skills.earthbreaker = 2; state.skills.faultBurst = 2;
    expect(describeSkillUpgrade(state, "earthbreaker").nextUnlocks).toEqual([]);
    state.skills.faultBurst = 3;
    expect(describeSkillUpgrade(state, "earthbreaker").nextUnlocks).toEqual(["万器归手"]);
    state.skills.earthbreaker = 3;
    state.skills.autonomousSite = 1;
    expect(describeSkillUpgrade(state, "manualMastery").nextUnlocks).toEqual([]);
    state.skills.deepCatalogue = 1;
    expect(describeSkillUpgrade(state, "manualMastery").nextUnlocks).toEqual(["秘术蓄能"]);
  });

  it("reveals final mastery from earth song on the first expedition", () => {
    const state = createInitialState(); state.skills.deepRitual = 1;
    expect(describeSkillUpgrade(state, "earthSong").nextUnlocks).toEqual(["地心主宰"]);
  });

  it("describes mastery as the paid victory action at final extraction", () => {
    const state = activeState(); state.layerIndex = 6; state.awaitingDescent = true; state.skills.earthSong = 1;
    const before = structuredClone(state), effect = describeSkillUpgrade(state, "coreMastery");
    expect(effect.lines.join(" ")).toContain("10B（10000M）"); expect(effect.lines.join(" ")).toContain("完成后停止作业");
    expect(effect.lines.join(" ")).not.toContain("→"); expect(effect.immediate).toBe(true); expect(state).toEqual(before);
  });

  it("explains the remaining excavation after buying mastery early", () => {
    const state = activeState(); expect(describeSkillUpgrade(state, "coreMastery").note).toContain("仍需挖通内核");
    state.skills.coreMastery = 1; const owned = describeSkillUpgrade(state, "coreMastery");
    expect(owned.maxed).toBe(true); expect(owned.lines.join(" ")).toContain("×5"); expect(owned.note).toContain("仍需挖通内核");
    state.layerIndex = 7; expect(describeSkillUpgrade(state, "coreMastery").note).toContain("作业已停止");
  });
});
