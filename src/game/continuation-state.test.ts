import { afterEach, describe, expect, it, vi } from "vitest";
import { purchase } from "./actions";
import { LAYERS, SKILLS } from "./content";
import { hasWon, isFinaleExtraction } from "./finale";
import { ENVELOPE_KEY, exportPortableSave, importPortableSave, loadGame, saveGame } from "./save";
import { estimateOffline, prestige } from "./simulation";
import { createInitialState, normalizeState } from "./state";
import { emptyTerrain } from "./terrain";
import type { GameState, SkillId } from "./types";

function storage(): Storage {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, clear: () => values.clear(), getItem: (key) => values.get(key) ?? null, key: (index) => [...values.keys()][index] ?? null, removeItem: (key) => void values.delete(key), setItem: (key, value) => void values.set(key, value) };
}

afterEach(() => vi.restoreAllMocks());

describe("finale continuation across persisted sessions", () => {
  it.each([1, 2] as const)("settles a recovered V7 finale once across reload and portable transfer under rules %i", (runRules) => {
    vi.spyOn(Math, "random").mockReturnValue(.999999);
    const legacy = createInitialState(1_000); legacy.version = 7; legacy.runRules = runRules;
    legacy.layerIndex = LAYERS.length; legacy.blockIndex = 0; legacy.blockHealth = 0; emptyTerrain(legacy);
    legacy.dirt = 49_000_000; legacy.workers.crawler = 7; legacy.skills.earthSong = 1;
    legacy.inventory.amber = 12; legacy.discoveries = ["amber"]; legacy.equipped = ["amber"];
    legacy.relicFragments = ["innerCoreRelic"]; legacy.badges = ["coreWitness"]; legacy.runStats.layersCleared = LAYERS.length;
    const source = storage(), target = storage(), now = legacy.lastSavedAt + 8 * 60 * 60 * 1000;
    source.setItem(ENVELOPE_KEY, JSON.stringify({ envelopeVersion: 1, playerId: "continuation-player", revision: 17, updatedAt: legacy.lastSavedAt, state: legacy }));
    const expected = normalizeState(legacy, now); const receipt = estimateOffline(expected, 8 * 60 * 60, () => .999999); expected.lastSavedAt = now;
    const loaded = loadGame(source, now);
    expect(loaded.state).toEqual(expected); expect(loaded.offlineDirt).toBe(receipt.dirt); expect(loaded.offlineDirt).toBeGreaterThan(0);
    expect(isFinaleExtraction(loaded.state)).toBe(true); expect(loaded.envelope.playerId).toBe("continuation-player");
    expect(saveGame(loaded.state, source, now)).toBe(true);
    expect(loadGame(source, now)).toMatchObject({ offlineSeconds: 0, offlineDirt: 0, state: expected });
    const transferTime = now + 3_600_000, imported = importPortableSave(exportPortableSave(loaded.state, source, now), target, transferTime)!;
    expect(imported).toEqual({ ...expected, lastSavedAt: transferTime });
    const nextExpected = structuredClone(imported), nextReceipt = estimateOffline(nextExpected, 60, () => .999999); nextExpected.lastSavedAt += 60_000;
    const resumed = loadGame(target, transferTime + 60_000);
    expect(resumed.state).toEqual(nextExpected); expect(resumed.offlineDirt).toBe(nextReceipt.dirt);
    expect(resumed.state.runStats.layersCleared).toBe(LAYERS.length); expect(resumed.state.relicFragments).toEqual(legacy.relicFragments);
  });

  it("persists an early paid mastery through transfer, offline victory, and a clean next expedition", () => {
    vi.spyOn(Math, "random").mockReturnValue(.999999);
    const state = createInitialState(1_000); state.layerIndex = LAYERS.length - 1; state.blockIndex = LAYERS.at(-1)!.blocks - 1; state.blockHealth = 100;
    state.workers.crawler = 1; state.research.automation = 2; state.coreData = 4; state.inventory.amber = 3; state.discoveries = ["amber"]; state.equipped = ["amber"];
    state.runStats.layersCleared = LAYERS.length - 1;
    for (const skill of SKILLS) if (skill.id !== "coreMastery") state.skills[skill.id as SkillId] = skill.maxLevel!;
    state.dirt = 10_000_000_000; expect(purchase(state, "coreMastery")).toBe(true); expect(state.dirt).toBe(0); expect(hasWon(state)).toBe(false);
    const source = storage(), target = storage();
    const imported = importPortableSave(exportPortableSave(state, source, 1_000), target, 2_000)!;
    expect(imported.skills.coreMastery).toBe(1); expect(hasWon(imported)).toBe(false);
    const completed = loadGame(target, 62_000).state;
    expect(hasWon(completed)).toBe(true); expect(completed.dirt).toBeGreaterThan(0); expect(completed.runStats.layersCleared).toBe(LAYERS.length);
    expect(saveGame(completed, target, 62_000)).toBe(true);
    const reloaded = loadGame(target, 8 * 60 * 60 * 1000 + 62_000);
    expect(reloaded.offlineDirt).toBe(0); expect(reloaded.offlineTreasures).toBe(0); expect(hasWon(reloaded.state)).toBe(true);
    const next = prestige(reloaded.state, 30_000_000)!;
    expect(next.state).toMatchObject({ dirt: 0, layerIndex: 0, awaitingDescent: false, coresReached: 1, skills: { coreMastery: 0 }, runModifier: "abundant" });
    for (const key of ["research", "discoveries", "equipped", "relicFragments", "badges"] as const) expect(next.state[key]).toEqual(completed[key]);
    expect(next.state.coreData).toBe(completed.coreData + next.earned);
    const newRunStore = storage(); expect(saveGame(next.state, newRunStore, 30_000_000)).toBe(true);
    const nextLoad: GameState = loadGame(newRunStore, 30_060_000).state;
    expect(nextLoad.dirt).toBe(0); expect(nextLoad.skills.coreMastery).toBe(0); expect(hasWon(nextLoad)).toBe(false); expect(isFinaleExtraction(nextLoad)).toBe(false);
    expect(nextLoad.inventory).toEqual(createInitialState(0).inventory); expect(nextLoad.terrain).toEqual(createInitialState(0).terrain);
  });
});
