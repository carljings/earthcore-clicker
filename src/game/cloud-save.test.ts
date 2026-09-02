import { describe, expect, it, vi } from "vitest";
import { CloudSaveClient, synchronizeSave } from "./cloud-save";
import { createEnvelope } from "./save-envelope";
import { createInitialState } from "./state";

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
});
