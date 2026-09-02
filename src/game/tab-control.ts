export const TAB_LEASE_KEY = "earthcore-clicker-active-tab-v1";
const TAB_LOCK_NAME = "earthcore-clicker-game-loop-v1", LEASE_MS = 15_000, HEARTBEAT_MS = 4_000;

export interface StorageLease { ownerId: string; expiresAt: number; }
export interface TabControl { kind: "web-lock" | "storage-lease" | "uncoordinated"; lost: Promise<void>; release(): void; }

export function readStorageLease(storage: Storage): StorageLease | null {
  try {
    const raw = storage.getItem(TAB_LEASE_KEY), parsed = raw ? JSON.parse(raw) as Partial<StorageLease> : null;
    return parsed && typeof parsed.ownerId === "string" && parsed.ownerId.length > 0 && Number.isFinite(parsed.expiresAt)
      ? { ownerId: parsed.ownerId, expiresAt: Number(parsed.expiresAt) }
      : null;
  } catch { return null; }
}

export function claimStorageLease(storage: Storage, ownerId: string, now: number, leaseMs = LEASE_MS): boolean {
  try {
    const current = readStorageLease(storage);
    if (current && current.ownerId !== ownerId && current.expiresAt > now) return false;
    storage.setItem(TAB_LEASE_KEY, JSON.stringify({ ownerId, expiresAt: now + leaseMs } satisfies StorageLease));
    return readStorageLease(storage)?.ownerId === ownerId;
  } catch { return false; }
}

export function releaseStorageLease(storage: Storage, ownerId: string): boolean {
  try {
    if (readStorageLease(storage)?.ownerId !== ownerId) return false;
    storage.removeItem(TAB_LEASE_KEY); return true;
  } catch { return false; }
}

export async function acquireTabControl(): Promise<TabControl | null> {
  const locks = typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : null;
  if (locks) {
    try { return await acquireWebLock(locks); }
    catch { /* localStorage lease below keeps older or restricted browsers usable. */ }
  }
  const storage = typeof localStorage === "undefined" ? null : localStorage;
  if (!storage) return unmanagedControl();
  const control = acquireStorageControl(storage);
  if (control) return control;
  return readStorageLease(storage) ? null : unmanagedControl();
}

function acquireWebLock(locks: LockManager): Promise<TabControl | null> {
  return new Promise<TabControl | null>((resolve, reject) => {
    void locks.request(TAB_LOCK_NAME, { mode: "exclusive", ifAvailable: true }, async (lock) => {
      if (!lock) { resolve(null); return; }
      let released = false, releaseHold = () => {};
      let markLost = () => {};
      const lost = new Promise<void>((lostResolve) => { markLost = lostResolve; });
      const hold = new Promise<void>((holdResolve) => { releaseHold = holdResolve; });
      resolve({ kind: "web-lock", lost, release: () => { if (released) return; released = true; releaseHold(); } });
      await hold; markLost();
    }).catch(reject);
  });
}

function acquireStorageControl(storage: Storage): TabControl | null {
  const ownerId = createOwnerId();
  if (!claimStorageLease(storage, ownerId, Date.now())) return null;
  let released = false, markLost = () => {};
  const lost = new Promise<void>((resolve) => { markLost = resolve; });
  const heartbeat = window.setInterval(() => {
    if (claimStorageLease(storage, ownerId, Date.now())) return;
    window.clearInterval(heartbeat); if (!released) markLost();
  }, HEARTBEAT_MS);
  return {
    kind: "storage-lease", lost,
    release: () => {
      if (released) return; released = true; window.clearInterval(heartbeat); releaseStorageLease(storage, ownerId); markLost();
    }
  };
}

function unmanagedControl(): TabControl {
  return { kind: "uncoordinated", lost: new Promise<void>(() => {}), release: () => {} };
}

function createOwnerId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
