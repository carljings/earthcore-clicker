import { describe, expect, it } from "vitest";
import { claimStorageLease, readStorageLease, releaseStorageLease } from "./tab-control";

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value)
  };
}

describe("single-tab storage lease fallback", () => {
  it("allows one owner and rejects a competing live tab", () => {
    const store = storage();
    expect(claimStorageLease(store, "tab-a", 1_000, 15_000)).toBe(true);
    expect(claimStorageLease(store, "tab-b", 2_000, 15_000)).toBe(false);
    expect(readStorageLease(store)).toEqual({ ownerId: "tab-a", expiresAt: 16_000 });
  });

  it("renews the current owner and lets another tab claim an expired lease", () => {
    const store = storage();
    expect(claimStorageLease(store, "tab-a", 1_000, 15_000)).toBe(true);
    expect(claimStorageLease(store, "tab-a", 5_000, 15_000)).toBe(true);
    expect(readStorageLease(store)?.expiresAt).toBe(20_000);
    expect(claimStorageLease(store, "tab-b", 19_999, 15_000)).toBe(false);
    expect(claimStorageLease(store, "tab-b", 20_000, 15_000)).toBe(true);
  });

  it("only lets the current owner release the lease", () => {
    const store = storage();
    expect(claimStorageLease(store, "tab-a", 1_000, 15_000)).toBe(true);
    expect(releaseStorageLease(store, "tab-b")).toBe(false);
    expect(readStorageLease(store)?.ownerId).toBe("tab-a");
    expect(releaseStorageLease(store, "tab-a")).toBe(true);
    expect(readStorageLease(store)).toBeNull();
  });

  it("treats malformed lease data as unowned", () => {
    const store = storage();
    store.setItem("earthcore-clicker-active-tab-v1", "not-json");
    expect(readStorageLease(store)).toBeNull();
    expect(claimStorageLease(store, "tab-a", 1_000, 15_000)).toBe(true);
  });
});
