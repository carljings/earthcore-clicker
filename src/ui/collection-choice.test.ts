import { describe, expect, it } from "vitest";
import { toggleEquippedTreasure } from "../game/actions";
import { getCollectionBonuses } from "../game/math";
import { createInitialState } from "../game/state";
import { collectionEquipAction } from "./upgrades";

describe("collection choices disclose the existing equip action", () => {
  it("names the slot until full, then the same oldest treasure that the action replaces", () => {
    const state = createInitialState(); state.discoveries = ["amber", "rootIdol", "copperButton", "surveyToken"];
    expect(collectionEquipAction(state, "amber")).toBe("装配至空位 1");
    for (const id of state.discoveries.slice(0, 3)) toggleEquippedTreasure(state, id);
    expect(collectionEquipAction(state, "surveyToken")).toBe("装配 · 替换最早装配【树脂琥珀】");
    toggleEquippedTreasure(state, "surveyToken");
    expect(state.equipped).toEqual(["rootIdol", "copperButton", "surveyToken"]);
    expect(collectionEquipAction(state, "amber")).toBe("装配 · 替换最早装配【根脉雕像】");
  });

  it("discloses removal without losing the discovered treasure's permanent bonus", () => {
    const state = createInitialState(); state.discoveries = ["amber"]; state.equipped = ["amber"];
    expect(collectionEquipAction(state, "amber")).toBe("已装配 · 点击卸下");
    const equippedBonus = getCollectionBonuses(state).click;
    toggleEquippedTreasure(state, "amber");
    expect(state.equipped).toEqual([]);
    expect(state.discoveries).toEqual(["amber"]);
    expect(getCollectionBonuses(state).click).toBe(equippedBonus / 2);
    expect(collectionEquipAction(state, "amber")).toBe("装配至空位 1");
  });

  it("reads the persisted equip order without changing the save", () => {
    const state = createInitialState(); state.discoveries = ["amber", "rootIdol", "copperButton", "surveyToken"];
    state.equipped = ["copperButton", "amber", "rootIdol"];
    const saved = JSON.stringify(state), restored = JSON.parse(saved);
    expect(collectionEquipAction(restored, "surveyToken")).toContain("旧站铜扣");
    expect(JSON.stringify(restored)).toBe(saved);
  });
});
