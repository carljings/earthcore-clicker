import { chooseNewerSave, parseEnvelope, type SaveEnvelope } from "./save-envelope";

const GAME_KEY = "earthcore-clicker";

interface CommonResult<T> { code: number; msg?: string; data?: T; }
interface BackendEnvelope { version: number; data: unknown; }
interface GameSavePayload {
  exists: boolean;
  gameKey: string;
  revision: number;
  envelopeVersion?: number;
  dataSize?: number;
  updatedAt?: string;
  envelope?: BackendEnvelope;
}

export interface CloudSaveRecord {
  serverRevision: number;
  envelope: SaveEnvelope;
  dataSize: number;
  updatedAt?: string;
}

export class CloudSaveError extends Error { constructor(message: string, public readonly status = 0) { super(message); } }
export class SaveConflictError extends CloudSaveError { constructor(public readonly remote: CloudSaveRecord | null) { super("云端存档已更新", 409); } }

export class CloudSaveClient {
  readonly configured: boolean;
  constructor(private readonly baseUrl: string, private readonly fetcher: typeof fetch = (input, init) => fetch(input, init), private readonly tenantId = "1") { this.baseUrl = baseUrl.replace(/\/$/u, ""); this.configured = /^https?:\/\//u.test(this.baseUrl); }

  async pull(accessToken: string, signal?: AbortSignal): Promise<CloudSaveRecord | null> {
    this.assertReady(accessToken);
    const response = await this.fetcher(`${this.baseUrl}/game-save`, { method: "GET", headers: this.headers(accessToken), signal });
    const result = await readResult<GameSavePayload>(response);
    if (!response.ok || result.code !== 0) throw new CloudSaveError(result.msg || `读取云存档失败（${response.status}）`, response.status);
    return parseRecord(result.data);
  }

  async push(accessToken: string, envelope: SaveEnvelope, serverRevision: number, signal?: AbortSignal): Promise<CloudSaveRecord> {
    this.assertReady(accessToken);
    const response = await this.fetcher(`${this.baseUrl}/game-save`, {
      method: "PUT",
      headers: { ...this.headers(accessToken), "Content-Type": "application/json", "If-Match": String(serverRevision) },
      body: JSON.stringify({ gameKey: GAME_KEY, envelope: { version: 1, data: envelope } }), signal
    });
    const result = await readResult<GameSavePayload>(response);
    if (response.status === 409 || result.code === 409) throw new SaveConflictError(parseRecord(result.data));
    if (!response.ok || result.code !== 0) throw new CloudSaveError(result.msg || `写入云存档失败（${response.status}）`, response.status);
    const record = parseRecord(result.data);
    if (!record) throw new CloudSaveError("云端返回了空存档", response.status);
    return record;
  }

  private headers(accessToken: string): Record<string, string> { return { Authorization: `Bearer ${accessToken}`, "tenant-id": this.tenantId, Accept: "application/json" }; }
  private assertReady(accessToken: string): void { if (!this.configured) throw new CloudSaveError("尚未配置芋道 App API"); if (!accessToken.trim()) throw new CloudSaveError("请先登录会员账号"); }
}

export async function synchronizeSave(client: CloudSaveClient, accessToken: string, local: SaveEnvelope): Promise<{ record: CloudSaveRecord; source: "local" | "remote" | "equal" }> {
  const remote = await client.pull(accessToken);
  if (!remote) return { record: await client.push(accessToken, local, 0), source: "local" };
  const source = chooseNewerSave(local, remote.envelope);
  if (source === "remote") return { record: remote, source };
  if (source === "equal") return { record: { ...remote, envelope: local }, source };
  try { return { record: await client.push(accessToken, local, remote.serverRevision), source }; }
  catch (error) {
    if (!(error instanceof SaveConflictError) || !error.remote) throw error;
    const conflictSource = chooseNewerSave(local, error.remote.envelope);
    if (conflictSource === "local") return { record: await client.push(accessToken, local, error.remote.serverRevision), source: "local" };
    return { record: error.remote, source: conflictSource === "equal" ? "equal" : "remote" };
  }
}

async function readResult<T>(response: Response): Promise<CommonResult<T>> {
  try { return await response.json() as CommonResult<T>; }
  catch { throw new CloudSaveError(`云存档接口返回了无法解析的响应（${response.status}）`, response.status); }
}

function parseRecord(payload: GameSavePayload | undefined): CloudSaveRecord | null {
  if (!payload || payload.exists === false) return null;
  if (payload.gameKey !== GAME_KEY || !Number.isSafeInteger(payload.revision) || payload.revision < 1 || payload.envelope?.version !== 1) throw new CloudSaveError("云端返回了无效的存档元数据");
  const envelope = parseEnvelope(payload.envelope.data);
  if (!envelope) throw new CloudSaveError("云端返回了不兼容的游戏存档");
  return { serverRevision: payload.revision, envelope, dataSize: Math.max(0, Number(payload.dataSize) || 0), updatedAt: payload.updatedAt };
}
