export const PRESENTATION_KEYS = { soundEnabled: "earthcore-clicker-sound-v1", reducedMotion: "earthcore-clicker-reduced-motion-v1" } as const;
export interface PresentationPreferences { soundEnabled: boolean; reducedMotion: boolean; }

export function loadPresentationPreferences(storage: Storage, systemReducedMotion: boolean): PresentationPreferences {
  const read = (key: keyof PresentationPreferences, fallback: boolean) => {
    try { const value = storage.getItem(PRESENTATION_KEYS[key]); return value === "true" ? true : value === "false" ? false : fallback; }
    catch { return fallback; }
  };
  return { soundEnabled: read("soundEnabled", true), reducedMotion: read("reducedMotion", systemReducedMotion) };
}

export function savePresentationPreference(storage: Storage, key: keyof PresentationPreferences, value: boolean): boolean {
  try { storage.setItem(PRESENTATION_KEYS[key], String(value)); return true; }
  catch { return false; }
}
