import { describe, expect, it } from "vitest";
import { LAYERS, TREASURES } from "./content";
import { claimContract, purchase, purchaseResearch } from "./actions";
import { getStats } from "./math";
import { advanceTime, calibrateCache, dealDamage, decodeEvent, descend, manualDrill, openCache, prestige, resolveEvent, sellAll, sellTreasure, storeTreasure } from "./simulation";
import { createInitialState } from "./state";

describe("expanded gameplay loop", () => {
  it("breaks a rock, pays dirt and can find a sellable treasure", () => {
    const state = createInitialState();
    dealDamage(state, state.blockHealth, true, () => 0);
    expect(state.dirt).toBeGreaterThan(0);
    expect(getStats(state).inventoryCount).toBe(1);
    const before = state.dirt;
    expect(sellAll(state)).toBeGreaterThan(0);
    expect(state.dirt).toBeGreaterThan(before);
    expect(getStats(state).inventoryCount).toBe(0);
  });

  it("uses stack slots, rejects a new type when full and frees the slot after selling", () => {
    const state = createInitialState();
    for (const item of TREASURES.slice(0, 10)) expect(storeTreasure(state, item)).toBe(true);
    expect(getStats(state).inventorySlotsUsed).toBe(10); expect(getStats(state).inventoryCapacity).toBe(10);
    expect(storeTreasure(state, TREASURES[0])).toBe(true); expect(state.inventory[TREASURES[0].id]).toBe(2);
    expect(storeTreasure(state, TREASURES[10])).toBe(false); expect(state.inventory[TREASURES[10].id]).toBe(0);
    const dirt = state.dirt; expect(sellTreasure(state, TREASURES[0].id)).toBeGreaterThan(0); expect(state.dirt).toBeGreaterThan(dirt); expect(state.inventory[TREASURES[0].id]).toBe(1);
    sellTreasure(state, TREASURES[0].id); expect(getStats(state).inventorySlotsUsed).toBe(9); expect(storeTreasure(state, TREASURES[10])).toBe(true);
  });

  it("uses dirt to buy visible tools and hired crews", () => {
    const state = createInitialState();
    state.dirt = 10_000;
    const before = getStats(state);
    expect(purchase(state, "striker")).toBe(true);
    expect(purchase(state, "crawler")).toBe(true);
    expect(getStats(state).clickDamage).toBeGreaterThan(before.clickDamage);
    expect(getStats(state).autoDamage).toBeGreaterThan(before.autoDamage);
  });

  it("lets the player farm a cleared layer before choosing to descend", () => {
    const state = createInitialState();
    dealDamage(state, 1_000_000, false, () => 1);
    expect(state.layerIndex).toBe(0);
    expect(state.awaitingDescent).toBe(true);
    expect(getStats(state).inventoryCount).toBeGreaterThanOrEqual(2);
    expect(state.sealedCaches).toBeGreaterThanOrEqual(1);
    const before = state.dirt;
    dealDamage(state, state.blockHealth, false, () => 1);
    expect(state.dirt).toBeGreaterThan(before);
    expect(descend(state)).toBe(true);
    expect(state.layerIndex).toBe(1);
  });

  it("gives the underground void a real damage bonus", () => {
    const state = createInitialState();
    const base = getStats(state).clickDamage;
    state.activeEvent = "地下空洞";
    expect(getStats(state).clickDamage).toBeGreaterThan(base);
  });

  it("supports repeatable prestige research", () => {
    const state = createInitialState();
    state.layerIndex = LAYERS.length; state.skills.coreMastery = 1;
    state.discoveries = ["amber", "fossil", "quartz"];
    const result = prestige(state);
    expect(result?.earned).toBe(3);
    const next = result!.state;
    expect(purchaseResearch(next, "drive")).toBe(true);
    expect(next.research.drive).toBe(1);
    next.coreData = 100;
    expect(purchaseResearch(next, "drive")).toBe(true);
    expect(next.research.drive).toBe(2);
  });

  it("enforces real skill-tree prerequisites", () => {
    const state = createInitialState();
    state.dirt = 100_000;
    expect(purchase(state, "combo")).toBe(false);
    expect(purchase(state, "force")).toBe(true);
    expect(purchase(state, "force")).toBe(true);
    expect(purchase(state, "combo")).toBe(true);
  });

  it("opens caches with three distinct player choices", () => {
    const power = createInitialState(); power.sealedCaches = 1;
    expect(openCache(power, "power", () => 0)).toContain("伤害 ×2");
    expect(power.boosts.damage).toBe(60);
    const wealth = createInitialState(); wealth.sealedCaches = 1;
    expect(openCache(wealth, "wealth", () => 0)).toContain("泥土");
    expect(wealth.dirt).toBeGreaterThan(0);
    expect(wealth.boosts.yield).toBe(45);
    const survey = createInitialState(); survey.sealedCaches = 1;
    expect(openCache(survey, "survey", () => 0)).toContain("获得");
    expect(getStats(survey).inventoryCount).toBe(1);
  });

  it("does not consume a survey cache when its new treasure cannot fit", () => {
    const state = createInitialState(); state.layerIndex = 1; state.sealedCaches = 1;
    for (const item of [...TREASURES.filter((entry) => entry.minLayer === 0), ...TREASURES.filter((entry) => entry.minLayer === 2).slice(0, 4)]) expect(storeTreasure(state, item)).toBe(true);
    expect(getStats(state).inventorySlotsUsed).toBe(10);
    expect(openCache(state, "survey", () => 0)).toContain("宝箱没有消耗");
    expect(state.sealedCaches).toBe(1); expect(state.runStats.cachesOpened).toBe(0);
  });

  it("grades the timing calibration minigame into different rewards", () => {
    const perfect = createInitialState(); perfect.sealedCaches = 1;
    expect(calibrateCache(perfect, .95, () => 0)).toContain("完美校准");
    expect(getStats(perfect).inventoryCount).toBe(2);
    expect(perfect.boosts.damage).toBe(90);
    const miss = createInitialState(); miss.sealedCaches = 1;
    expect(calibrateCache(miss, .1, () => .99)).toContain("校准偏移");
    expect(miss.dirt).toBeGreaterThan(0);
  });

  it("reports calibration boosts without claiming unreceived treasures when the bag is full", () => {
    const state = createInitialState(); state.layerIndex = 6; state.sealedCaches = 2;
    for (const item of TREASURES.slice(0, 10)) storeTreasure(state, item);
    const perfect = calibrateCache(state, .95, () => .999)!;
    expect(perfect).toContain("宝物未收入"); expect(perfect).not.toContain("获得 L"); expect(perfect).toContain("90 游戏秒");
    expect(getStats(state).inventoryCount).toBe(10); expect(state.boosts.damage).toBe(90);
    const before = structuredClone(state), normal = calibrateCache(state, .65, () => .999)!;
    expect(normal).toContain("宝物未收入"); expect(normal).not.toContain("获得 L"); expect(normal).toContain("宝箱已保留"); expect(state).toEqual(before);
  });

  it("names only stored calibration treasures when one slot remains", () => {
    const state = createInitialState(); state.layerIndex = 6; state.sealedCaches = 1;
    for (const item of TREASURES.slice(0, 9)) storeTreasure(state, item);
    const rolls = [.8, 0, .999, 0]; const message = calibrateCache(state, .95, () => rolls.shift() ?? .999)!;
    expect(state.inventory.gravityEye).toBe(1); expect(state.inventory.earthHeart).toBe(0);
    expect(message).toContain("获得 L3 引力之眼"); expect(message).toContain("1 件宝物未收入"); expect(message).toContain("90 游戏秒");
  });

  it("makes contracts claimable only after their goals", () => {
    const state = createInitialState();
    expect(claimContract(state, "firstSale")).toBe(false);
    state.runStats.itemsSold = 5;
    expect(claimContract(state, "firstSale")).toBe(true);
    expect(state.dirt).toBe(350);
    expect(claimContract(state, "firstSale")).toBe(false);
  });

  it("turns timed events into a real secure-or-push decision", () => {
    const secure = createInitialState(); secure.activeEvent = "化石富集"; secure.eventSeconds = 10;
    expect(resolveEvent(secure, "secure", () => 0)).toContain("已封存");
    expect(getStats(secure).inventoryCount).toBe(1);
    const push = createInitialState(); push.activeEvent = "地下空洞"; push.eventSeconds = 10;
    expect(resolveEvent(push, "push", () => 0)).toContain("超限成功");
    expect(push.sealedCaches).toBe(1);
    expect(push.boosts.damage).toBe(30);
    const failed = createInitialState(); failed.activeEvent = "磁暴前兆"; failed.eventSeconds = 10;
    resolveEvent(failed, "push", () => .99);
    expect(failed.blockHealth).toBeLessThanOrEqual(getStats(failed).blockMaxHealth);
  });

  it("rewards a correctly repeated geological spectrum", () => {
    const state = createInitialState(); state.activeEvent = "磁暴前兆"; state.eventSeconds = 10;
    expect(decodeEvent(state, true, () => 0)).toContain("解码成功");
    expect(state.sealedCaches).toBe(2);
    expect(getStats(state).inventoryCount).toBe(1);
  });

  it("rewards spatially precise drilling with extra damage", () => {
    const normal = createInitialState(), aimed = createInitialState();
    const normalDamage = manualDrill(normal, () => .99, 1);
    const aimedDamage = manualDrill(aimed, () => .99, 1.75);
    expect(aimedDamage).toBeGreaterThan(normalDamage);
  });

  it("adds visible dirt currency on every manual dig", () => {
    const state = createInitialState();
    manualDrill(state, () => .99);
    expect(state.dirt).toBeGreaterThan(0);
  });

  it("binds a manual hit to one terrain tile and grants nothing on an empty tile", () => {
    const state = createInitialState(), other = { ...state.terrain[4] }, blockBefore = state.blockHealth;
    expect(manualDrill(state, () => .99, 1, 3)).toBeGreaterThan(0);
    expect(state.terrain[3].health).toBeLessThan(other.health); expect(state.terrain[4]).toEqual(other);
    state.terrain[3] = { stage: 4, health: 0 }; const dirtBefore = state.dirt, healthBefore = state.blockHealth;
    expect(manualDrill(state, () => .99, 1, 3)).toBe(0); expect(state.dirt).toBe(dirtBefore); expect(state.blockHealth).toBe(healthBefore); expect(blockBefore).toBeGreaterThan(state.blockHealth);
  });

  it("does not apply online automatic production while every worker is walking", () => {
    const state = createInitialState(); state.workers.crawler = 1; const health = state.blockHealth;
    advanceTime(state, 1, () => 1, []);
    expect(state.blockHealth).toBe(health); expect(state.terrain.every((tile) => tile.health === 480)).toBe(true); expect(state.dirt).toBe(0);
  });

  it("routes automatic production into the crew-selected terrain tile", () => {
    const state = createInitialState(); state.workers.crawler = 1; const before = state.terrain[9].health;
    advanceTime(state, 1, () => 1, [{ tileIndex: 9, weight: 1, x: .5, y: .5 }]);
    expect(state.terrain[9].health).toBeLessThan(before); expect(state.terrain[8].health).toBe(before);
  });

  it("splits simultaneous worker strikes across their own tiles without spilling overkill", () => {
    const state = createInitialState(); state.workers.crawler = 2;
    advanceTime(state, 1, () => 1, [
      { tileIndex: 3, weight: .5, x: .2, y: .2 },
      { tileIndex: 17, weight: .5, x: .7, y: .4 }
    ]);
    expect(state.terrain[3].health).toBeLessThan(480); expect(state.terrain[17].health).toBeLessThan(480);
    expect(state.terrain[4].health).toBe(480); expect(state.terrain[18].health).toBe(480);
  });

  it("makes a stronger physical tool produce visibly more dirt", () => {
    const state = createInitialState(), spoon = createInitialState();
    manualDrill(spoon, () => .99, 1);
    manualDrill(state, () => .99, 1.55);
    expect(state.dirt).toBeGreaterThan(spoon.dirt);
  });

  it("starts later expeditions with rotating geological conditions", () => {
    const state = createInitialState(); state.layerIndex = LAYERS.length; state.skills.coreMastery = 1;
    const next = prestige(state)!.state;
    expect(next.runModifier).toBe("abundant");
    expect(getStats(next).findChance).toBeGreaterThan(getStats(createInitialState()).findChance);
  });
});
