import { describe, expect, it, vi } from "vitest";
import { CloudSaveClient, synchronizeSave } from "./cloud-save";
import { createEnvelope } from "./save-envelope";
import { createInitialState, normalizeState } from "./state";

const ok = (data: unknown, status = 200, code = 0, msg = "") => new Response(JSON.stringify({ code, msg, data }), { status, headers: { "Content-Type": "application/json" } });

describe("Yudao cloud save client", () => {
  it("pulls the authenticated member save from the Yudao CommonResult envelope", async () => {
    const envelope = createEnvelope(createInitialState(), null, 1000), fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ exists: true, gameKey: "earthcore-clicker", revision: 7, envelope: { version: 1, data: envelope } })), client = new CloudSaveClient("http://127.0.0.1:48080/app-api", fetcher);
    const record = await client.pull("access-token");
    expect(record).toMatchObject({ serverRevision: 7, envelope: { playerId: envelope.playerId } });
    expect(fetcher).toHaveBeenCalledWith("http://127.0.0.1:48080/app-api/game-save", expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer access-token", "tenant-id": "1" }) }));
  });

  it("pushes the version-one backend envelope with If-Match", async () => {
    const envelope = createEnvelope(createInitialState(), null, 1000), fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ exists: true, gameKey: "earthcore-clicker", revision: 4, envelope: { version: 1, data: envelope } })), client = new CloudSaveClient("http://127.0.0.1:48080/app-api", fetcher);
    await expect(client.push("access-token", envelope, 3)).resolves.toMatchObject({ serverRevision: 4 });
    const request = fetcher.mock.calls[0][1]!;
    expect(request.headers).toMatchObject({ Authorization: "Bearer access-token", "If-Match": "3", "tenant-id": "1" });
    expect(JSON.parse(String(request.body))).toEqual({ gameKey: "earthcore-clicker", envelope: { version: 1, data: envelope } });
  });

  it("surfaces the current member save on an optimistic conflict", async () => {
    const envelope = createEnvelope(createInitialState(), null, 1000), fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ exists: true, gameKey: "earthcore-clicker", revision: 5, envelope: { version: 1, data: envelope } }, 409, 409, "conflict")), client = new CloudSaveClient("http://127.0.0.1:48080/app-api", fetcher);
    await expect(client.push("access-token", envelope, 3)).rejects.toMatchObject({ remote: { serverRevision: 5 } });
  });

  it("uploads a first local save and downloads a newer remote save", async () => {
    const local = createEnvelope(createInitialState(), null, 1000), fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ exists: false, gameKey: "earthcore-clicker", revision: 0 }))
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 1, envelope: { version: 1, data: local } })), client = new CloudSaveClient("http://127.0.0.1:48080/app-api", fetcher);
    await expect(synchronizeSave(client, "access-token", local)).resolves.toMatchObject({ source: "local", record: { serverRevision: 1 } });

    const remoteEnvelope = { ...local, revision: local.revision + 2, updatedAt: 3000 }, remoteClient = new CloudSaveClient("http://127.0.0.1:48080/app-api", vi.fn<typeof fetch>().mockResolvedValue(ok({ exists: true, gameKey: "earthcore-clicker", revision: 8, envelope: { version: 1, data: remoteEnvelope } })));
    await expect(synchronizeSave(remoteClient, "access-token", local)).resolves.toMatchObject({ source: "remote", record: { serverRevision: 8 } });
  });

  it("requires an explicit choice before a newer classic cloud run can replace a progressed deep run", async () => {
    const state = createInitialState(1_000); state.dirt = 1; state.terrain[0].health -= 2;
    const local = createEnvelope(state, null, 1_000), before = JSON.stringify(local), remote = createEnvelope(normalizeState({ version: 6, dirt: 999 }), local, 2_000);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ exists: true, gameKey: "earthcore-clicker", revision: 7, envelope: { version: 1, data: remote } }));
    await expect(synchronizeSave(new CloudSaveClient("https://example.test/app-api", fetcher), "access-token", local)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/下载云端.*上传本地/u), remote: { serverRevision: 7 } });
    expect(fetcher).toHaveBeenCalledTimes(1); expect(JSON.stringify(local)).toBe(before);
  });

  it("allows a fresh device to adopt a newer classic cloud run", async () => {
    const local = createEnvelope(createInitialState(1_000), null, 1_000), remote = createEnvelope(normalizeState({ version: 6, dirt: 999 }), local, 2_000);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ exists: true, gameKey: "earthcore-clicker", revision: 7, envelope: { version: 1, data: remote } }));
    await expect(synchronizeSave(new CloudSaveClient("https://example.test/app-api", fetcher), "access-token", local)).resolves.toMatchObject({ source: "remote", record: { envelope: { state: { runRules: 1, dirt: 999 } } } });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("also protects deep progress when the newer classic run arrives in a 409 response", async () => {
    const state = createInitialState(1_000); state.dirt = 20;
    const local = createEnvelope(state, null, 2_000), earlier = { ...createEnvelope(normalizeState({ version: 6, dirt: 999 }), null, 1_000), revision: 0 }, later = { ...earlier, revision: 5, updatedAt: 3_000 };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 7, envelope: { version: 1, data: earlier } }))
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 8, envelope: { version: 1, data: later } }, 409, 409));
    await expect(synchronizeSave(new CloudSaveClient("https://example.test/app-api", fetcher), "access-token", local)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/下载云端.*上传本地/u), remote: { serverRevision: 8 } });
    expect(fetcher).toHaveBeenCalledTimes(2); expect(local.state).toMatchObject({ runRules: 2, dirt: 20 });
  });

  it("retains the local state on an equal-version conflict instead of adopting a different remote run", async () => {
    const state = createInitialState(1_000); state.dirt = 20;
    const local = createEnvelope(state, null, 2_000), remote = { ...local, state: normalizeState({ version: 6, dirt: 999 }) };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 7, envelope: { version: 1, data: { ...remote, revision: 0 } } }))
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 8, envelope: { version: 1, data: remote } }, 409, 409));
    await expect(synchronizeSave(new CloudSaveClient("https://example.test/app-api", fetcher), "access-token", local)).resolves.toMatchObject({ source: "equal", record: { serverRevision: 8, envelope: { state: { runRules: 2, dirt: 20 } } } });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps a second optimistic conflict explicit when a local-newer retry races again", async () => {
    const state = createInitialState(1_000); state.dirt = 20;
    const local = { ...createEnvelope(state, null, 2_000), revision: 5 }, old = createEnvelope(normalizeState({ version: 6, dirt: 999 }), null, 1_000), latest = { ...old, revision: 6 };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 7, envelope: { version: 1, data: old } }))
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 8, envelope: { version: 1, data: old } }, 409, 409))
      .mockResolvedValueOnce(ok({ exists: true, gameKey: "earthcore-clicker", revision: 9, envelope: { version: 1, data: latest } }, 409, 409));
    await expect(synchronizeSave(new CloudSaveClient("https://example.test/app-api", fetcher), "access-token", local)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/下载云端.*上传本地/u), remote: { serverRevision: 9 } });
    expect(fetcher).toHaveBeenCalledTimes(3); expect(local.state).toMatchObject({ runRules: 2, dirt: 20 });
  });
});
