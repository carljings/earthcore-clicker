import { describe, expect, it } from "vitest";
import { purchase } from "../game/actions";
import { RELIC_FRAGMENTS, TOOLS, TREASURES, WORKERS } from "../game/content";
import { getStats } from "../game/math";
import { dealDamage, maybeDiscoverRelic } from "../game/simulation";
import { createInitialState } from "../game/state";
import { previewPurchase, productionSignature, purchaseBenefit } from "./purchase-preview";

describe("one-purchase production previews", () => {
  it.each([1, 2] as const)("matches a real purchase for every tool and worker under rules %s", (rules) => {
    const state = createInitialState(); state.runRules = rules; state.dirt = 1e15;
    Object.assign(state.tools, { striker: 4, resonator: 2, scanner: 1, breaker: 2, extractor: 1 });
    Object.assign(state.workers, { crawler: 2, sporeling: 3, badger: 1, engineer: 2, hauler: 3, rootkeeper: 2 });
    Object.assign(state.skills, { crew: 3, coordination: 2, toolNetwork: 2, rootChorus: 2, sporeTraining: 3 });
    state.research.automation = 2; state.combo = 21; state.boosts.damage = 10;
    state.discoveries.push("amber", "quartz"); state.relicFragments.push("surfaceRelic");
    for (const item of [...TOOLS, ...WORKERS]) {
      const live = structuredClone(state), predicted = previewPurchase(live, item.id);
      expect(purchase(live, item.id)).toBe(true);
      expect(predicted).toEqual(getStats(live));
      expect(Object.values(predicted).every((value) => typeof value !== "number" || Number.isFinite(value))).toBe(true);
      expect(purchaseBenefit(state, item.id)).not.toMatch(/NaN|Infinity|\+0(?:力|%|百分点)/u);
    }
  });

  it("does not call a capped probability tool useless while it still adds a usable tool", () => {
    const state = createInitialState(); state.skills.fortune = 8; state.skills.deepCatalogue = 1; state.boosts.find = 20;
    expect(purchaseBenefit(state, "scanner")).toBe("场上工具 +1 件");
    state.tools.scanner = 8;
    expect(purchaseBenefit(state, "scanner")).toBe("当前相关效果已达上限");
  });

  it("labels inactive support and additive combo coefficients without claiming immediate output", () => {
    const state = createInitialState(); state.workers.rootkeeper = 3; state.skills.rootChorus = 2;
    expect(purchaseBenefit(state, "rootkeeper")).toBe("根脉系数 +10.4百分点 · 待挖土工加入");
    expect(purchaseBenefit(state, "engineer")).toContain("待添置工具或挖土工");
    expect(purchaseBenefit(state, "resonator")).toContain("每次连击加成 +0.5百分点");
  });

  it("makes clear a capacitor extends future geological events", () => {
    const state = createInitialState(); state.activeEvent = "地下空洞"; state.eventSeconds = 5; state.runModifier = "volatile";
    expect(purchaseBenefit(state, "capacitor")).toContain("下次地层事件 +4.9秒");
    expect(state.eventSeconds).toBe(5);
  });

  it("does not round a positive near-cap gain down to a zero benefit", () => {
    const state = createInitialState(); state.tools.scanner = 19; state.workers.engineer = 8; state.workers.surveyor = 1; state.skills.fortune = 5;
    expect(purchaseBenefit(state, "scanner")).toContain("寻宝 +<0.1百分点");
  });

  it("shows the archivist's real rarity and relic gains after cache chance caps", () => {
    const state = createInitialState(); state.layerIndex = 4; state.dirt = 1e12; state.workers.archivist = 6;
    Object.assign(state.skills, { cacheHunting: 4, prospectorSpell: 3, deepVault: 3 }); state.runModifier = "volatile";
    state.discoveries.push("shellPlate", "garnetGear", "nickelCrown"); state.equipped.push(...state.discoveries);
    const next = structuredClone(state); expect(purchase(next, "archivist")).toBe(true);
    expect(getStats(state).cacheChance).toBe(.62); expect(getStats(next).cacheChance).toBe(.62);
    expect(purchaseBenefit(state, "archivist")).toBe("挖掘宝物高阶占比 +1.2百分点 · 本层遗迹发现 +0.6百分点");
    for (const [candidate, tier] of [[state, 2], [next, 3]] as const) {
      const rolls = [0, .802, 0, .9, .9];
      dealDamage(candidate, candidate.blockHealth, false, () => rolls.shift() ?? .9);
      expect(TREASURES.find((item) => candidate.inventory[item.id] > 0)?.tier).toBe(tier);
    }
    expect(maybeDiscoverRelic(state, () => .057)).toBeNull();
    expect(maybeDiscoverRelic(next, () => .057)?.id).toBe("lowerMantleRelic");
  });

  it("distinguishes remaining current or future relic benefits from fully capped effects", () => {
    const state = createInitialState(); state.workers.archivist = 51;
    expect(purchaseBenefit(state, "archivist")).toBe("本层遗迹发现 +0.6百分点");
    state.relicFragments.push("surfaceRelic");
    expect(purchaseBenefit(state, "archivist")).toBe("后续地层遗迹发现 +0.6百分点");
    const beforeDescent = productionSignature(state); state.layerIndex = 1;
    expect(productionSignature(state)).not.toBe(beforeDescent);
    expect(purchaseBenefit(state, "archivist")).toBe("本层遗迹发现 +0.6百分点");
    state.relicFragments = RELIC_FRAGMENTS.map((relic) => relic.id);
    expect(purchaseBenefit(state, "archivist")).toBe("当前相关效果已达上限");
  });

  it("clamps the archivist's effective relic probability at certainty", () => {
    const state = createInitialState(); state.workers.archivist = 163;
    expect(purchaseBenefit(state, "archivist")).toBe("本层遗迹发现 +0.4百分点");
    state.workers.archivist = 164;
    expect(purchaseBenefit(state, "archivist")).toBe("当前相关效果已达上限");
  });
});
