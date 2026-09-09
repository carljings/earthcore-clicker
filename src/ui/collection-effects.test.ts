import { describe, expect, it } from "vitest";
import { toggleEquippedTreasure } from "../game/actions";
import { TREASURES } from "../game/content";
import { getCollectionBonuses, getStats } from "../game/math";
import { descend } from "../game/simulation";
import { createInitialState } from "../game/state";
import type { CollectionEffect, GameState, TreasureId } from "../game/types";
import { describeCollectionEquip } from "./collection-effects";

const treasureFor = (effect: CollectionEffect) => TREASURES.find(item => item.effect === effect)!.id;
function discover(state: GameState, ...ids: TreasureId[]) { state.discoveries = [...new Set([...state.discoveries, ...ids])]; }
function expectActualToggle(state: GameState, id: TreasureId) {
  const original = structuredClone(state), result = describeCollectionEquip(state, id), next = structuredClone(state);
  expect(state).toEqual(original);
  expect(toggleEquippedTreasure(next, id)).toBe(true);
  const before = getStats(state), after = getStats(next);
  for (const change of result.changes) {
    if (change.stat === "eventDurationMultiplier") {
      expect(change.before).toBeCloseTo((1 + getCollectionBonuses(state).event) * (state.runModifier === "volatile" ? 1.65 : 1));
      expect(change.after).toBeCloseTo((1 + getCollectionBonuses(next).event) * (next.runModifier === "volatile" ? 1.65 : 1));
    } else { expect(change.before).toBe(before[change.stat]); expect(change.after).toBe(after[change.stat]); }
  }
  return result;
}

describe("collection equipment previews follow the actual toggle", () => {
  it("includes trained spore workers and their manual teamwork without mutating the state", () => {
    const state = createInitialState(1); state.workers.sporeling = 2; state.skills.sporeTraining = 3; state.skills.crew = 2; state.boosts.damage = 30; discover(state, "rootIdol");
    const result = expectActualToggle(state, "rootIdol");
    expect(result.action).toBe("equip"); expect(result.replaced).toBeUndefined(); expect(result.benefit).toBe(true);
    expect(result.changes.find(change => change.stat === "autoDamage")!.after).toBeGreaterThan(getStats(state).autoDamage);
    expect(result.changes.find(change => change.stat === "clickDamage")!.after).toBeGreaterThan(getStats(state).clickDamage);
    expect(result.note).toContain("×1 理论值");
  });

  it("shows only the actual losses when a capped find treasure replaces the oldest of three slots", () => {
    const state = createInitialState(1); state.workers.crawler = 1; state.tools.scanner = 50;
    discover(state, "rootIdol", "clayWhistle", "amber", "surveyToken"); state.equipped = ["rootIdol", "clayWhistle", "amber"];
    const result = expectActualToggle(state, "surveyToken"), auto = result.changes.find(change => change.stat === "autoDamage")!;
    expect(result.replaced).toBe("rootIdol"); expect(auto.before).toBeCloseTo(194.4); expect(auto.after).toBeCloseTo(190.8);
    expect(result.changes.find(change => change.stat === "findChance")).toEqual({ stat: "findChance", before: .92, after: .92 });
    expect(result.lines).toContain("宝物发现率 92% → 92%"); expect(result.note).toContain("已封顶 92%");
    expect(result.note).toContain("替换【根脉雕像】会失去其装配加成"); expect(result.benefit).toBe(false); expect(result.caution).toBe(true);
  });

  it.each(["find", "cache", "crit"] as const)("reports unchanged %s probability at the cap, including unequip", effect => {
    const state = createInitialState(1), id = treasureFor(effect); discover(state, id);
    state.tools.scanner = 50; state.workers.archivist = 60; state.tools.breaker = 20;
    const equip = expectActualToggle(state, id); expect(equip.benefit).toBe(false); expect(equip.note).toContain("本次不变");
    toggleEquippedTreasure(state, id); const unequip = expectActualToggle(state, id); expect(unequip.action).toBe("unequip"); expect(unequip.note).toContain("本次不变");
  });

  it("shows a partially capped gain instead of the nominal six percent", () => {
    const state = createInitialState(1); state.tools.scanner = 14; state.skills.deepCatalogue = 1; discover(state, "surveyToken");
    const result = expectActualToggle(state, "surveyToken"), find = result.changes.find(change => change.stat === "findChance")!;
    expect(find.before).toBeCloseTo(.896); expect(find.after).toBe(.92); expect(find.after - find.before).toBeCloseTo(.024);
    expect(result.note).toContain("达到上限 92%"); expect(result.benefit).toBe(true);
  });

  it("unequips the chosen treasure without replacing another and keeps its discovery bonus", () => {
    const state = createInitialState(1); state.workers.crawler = 1; discover(state, "amber", "rootIdol", "surveyToken"); state.equipped = ["amber", "rootIdol", "surveyToken"];
    const result = expectActualToggle(state, "rootIdol"), auto = result.changes.find(change => change.stat === "autoDamage")!;
    expect(result.action).toBe("unequip"); expect(result.replaced).toBeUndefined(); expect(auto.before).toBeCloseTo(187.2); expect(auto.after).toBeCloseTo(183.6); expect(result.caution).toBe(true);
  });

  it("does not promise automatic income when only support workers exist", () => {
    const state = createInitialState(1); state.workers.rootkeeper = 2; state.workers.hauler = 1; discover(state, "rootIdol");
    const result = expectActualToggle(state, "rootIdol");
    expect(result.changes.find(change => change.stat === "autoDamage")).toEqual({ stat: "autoDamage", before: 0, after: 0 });
    expect(result.note).toContain("当前没有挖土工"); expect(result.benefit).toBe(false); expect(result.caution).toBe(true);
  });

  it.each(["click", "dirt", "sale"] as const)("uses the real %s multiplier with research and active boosts", effect => {
    const state = createInitialState(1), id = treasureFor(effect); discover(state, id); state.inventory.amber = 1;
    state.research.geology = 3; state.research.drive = 2; state.skills.planetPulse = 2; state.skills.force = 4; state.skills.appraisal = 2; state.boosts.damage = 30; state.boosts.yield = 30;
    const result = expectActualToggle(state, id); expect(result.changes.some(change => change.after > change.before)).toBe(true); expect(result.benefit).toBe(true);
  });

  it("labels event changes as future only and matches the next real descent timer", () => {
    const state = createInitialState(1), id = treasureFor("event"); discover(state, id); state.runModifier = "volatile"; state.tools.capacitor = 2; state.activeEvent = "地下空洞"; state.eventSeconds = 8;
    const result = expectActualToggle(state, id), event = result.changes.find(change => change.stat === "eventDurationMultiplier")!;
    expect(result.note).toContain("当前事件倒计时不变"); expect(state.eventSeconds).toBe(8); expect(result.benefit).toBe(false);
    const before = structuredClone(state), after = structuredClone(state); before.awaitingDescent = true; after.awaitingDescent = true; toggleEquippedTreasure(after, id);
    expect(descend(before)).toBe(true); expect(descend(after)).toBe(true);
    expect(before.eventSeconds).toBeCloseTo((18 + state.tools.capacitor * 3) * event.before);
    expect(after.eventSeconds).toBeCloseTo((18 + state.tools.capacitor * 3) * event.after);
    expect(expectActualToggle(after, id).changes.find(change => change.stat === "eventDurationMultiplier")!.after).toBeCloseTo(event.before);
  });

  it("does not claim mining gains at the core but retains meaningful sale changes", () => {
    const state = createInitialState(1), sale = treasureFor("sale"); state.layerIndex = 7; state.workers.sporeling = 1; discover(state, "rootIdol", sale); state.inventory.amber = 2;
    const mining = expectActualToggle(state, "rootIdol"); expect(mining.benefit).toBe(false); expect(mining.caution).toBe(true); expect(mining.note).toContain("挖掘数值仅为保留参数");
    expect(expectActualToggle(state, sale).benefit).toBe(true);
    state.inventory.amber = 0; const empty = expectActualToggle(state, sale); expect(empty.benefit).toBe(false); expect(empty.note).toContain("当前背包为空");
  });

  it("rejects undiscovered equipment without changing any state", () => {
    const state = createInitialState(1), original = structuredClone(state), result = describeCollectionEquip(state, "rootIdol");
    expect(result.action).toBe("unavailable"); expect(result.changes).toEqual([]); expect(state).toEqual(original);
  });
});
