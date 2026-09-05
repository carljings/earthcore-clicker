import { describe, expect, it } from "vitest";
import { loadPresentationPreferences, savePresentationPreference, PRESENTATION_KEYS } from "./preferences";

function store(): Storage { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } } as Storage; }

describe("presentation preferences", () => {
  it("starts with full motion and preserves the user's later choice", () => {
    const storage = store(); expect(loadPresentationPreferences(storage)).toEqual({ soundEnabled: true, reducedMotion: false });
    savePresentationPreference(storage, "reducedMotion", true); expect(loadPresentationPreferences(storage).reducedMotion).toBe(true);
    savePresentationPreference(storage, "reducedMotion", false); expect(loadPresentationPreferences(storage).reducedMotion).toBe(false);
  });
  it("keeps muted sound and reduced motion on reload without touching game progress", () => {
    const storage = store(); storage.setItem("earthcore-clicker-save-v1", "progress");
    expect(savePresentationPreference(storage, "soundEnabled", false)).toBe(true); savePresentationPreference(storage, "reducedMotion", true);
    expect(loadPresentationPreferences(storage)).toEqual({ soundEnabled: false, reducedMotion: true });
    expect(storage.getItem("earthcore-clicker-save-v1")).toBe("progress");
  });
  it("falls back for invalid stored values", () => {
    const storage = store(); storage.setItem(PRESENTATION_KEYS.soundEnabled, "null"); storage.setItem(PRESENTATION_KEYS.reducedMotion, "0");
    expect(loadPresentationPreferences(storage)).toEqual({ soundEnabled: true, reducedMotion: false });
  });
  it("does not crash if preference storage is denied", () => {
    const storage = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } } as unknown as Storage;
    expect(loadPresentationPreferences(storage).soundEnabled).toBe(true); expect(savePresentationPreference(storage, "soundEnabled", false)).toBe(false);
  });
});
