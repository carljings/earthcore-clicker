import { describe, expect, it } from "vitest";
import { loadPresentationPreferences, savePresentationPreference, PRESENTATION_KEYS } from "./preferences";

function store(): Storage { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } } as Storage; }

describe("presentation preferences", () => {
  it("uses system motion preference only when the user has not chosen", () => {
    const storage = store(); expect(loadPresentationPreferences(storage, false)).toEqual({ soundEnabled: true, reducedMotion: false });
    expect(loadPresentationPreferences(storage, true).reducedMotion).toBe(true);
    savePresentationPreference(storage, "reducedMotion", false); expect(loadPresentationPreferences(storage, true).reducedMotion).toBe(false);
  });
  it("keeps muted sound and reduced motion on reload without touching game progress", () => {
    const storage = store(); storage.setItem("earthcore-clicker-save-v1", "progress");
    expect(savePresentationPreference(storage, "soundEnabled", false)).toBe(true); savePresentationPreference(storage, "reducedMotion", true);
    expect(loadPresentationPreferences(storage, false)).toEqual({ soundEnabled: false, reducedMotion: true });
    expect(storage.getItem("earthcore-clicker-save-v1")).toBe("progress");
  });
  it("falls back for invalid stored values", () => {
    const storage = store(); storage.setItem(PRESENTATION_KEYS.soundEnabled, "null"); storage.setItem(PRESENTATION_KEYS.reducedMotion, "0");
    expect(loadPresentationPreferences(storage, true)).toEqual({ soundEnabled: true, reducedMotion: true });
  });
  it("does not crash if preference storage is denied", () => {
    const storage = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } } as unknown as Storage;
    expect(loadPresentationPreferences(storage, false).soundEnabled).toBe(true); expect(savePresentationPreference(storage, "soundEnabled", false)).toBe(false);
  });
});
