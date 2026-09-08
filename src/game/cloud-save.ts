import { chooseNewerSave, parseEnvelope, type SaveEnvelope } from "./save-envelope";
import { createInitialState } from "./state";
import type { GameState } from "./types";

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
export class SaveConflictError extends CloudSaveError { constructor(public readonly remote: CloudSaveRecord | null, message = "云端存档已更新") { super(message, 409); } }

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

export async function synchronizeSave(client: CloudSaveClient, accessToken: string, local: SaveEnvelope, signal?: AbortSignal): Promise<{ record: CloudSaveRecord; source: "local" | "remote" | "equal" }> {
  const remote = await client.pull(accessToken, signal);
  assertActiveRequest(signal);
  if (!remote) return { record: await client.push(accessToken, local, 0, signal), source: "local" };
  const source = chooseNewerSave(local, remote.envelope);
  if (source === "remote") { assertCompatibleRemote(local, remote); return { record: remote, source }; }
  if (source === "equal") return { record: { ...remote, envelope: local }, source };
  try { return { record: await client.push(accessToken, local, remote.serverRevision, signal), source }; }
  catch (error) {
    assertActiveRequest(signal);
    if (!(error instanceof SaveConflictError) || !error.remote) throw error;
    const conflictSource = chooseNewerSave(local, error.remote.envelope);
    if (conflictSource === "local") {
      try { return { record: await client.push(accessToken, local, error.remote.serverRevision, signal), source: "local" }; }
      catch (retryError) {
        if (retryError instanceof SaveConflictError && retryError.remote) assertCompatibleRemote(local, retryError.remote);
        throw retryError;
      }
    }
    if (conflictSource === "equal") return { record: { ...error.remote, envelope: local }, source: "equal" };
    assertCompatibleRemote(local, error.remote);
    return { record: error.remote, source: "remote" };
  }
}

function assertActiveRequest(signal?: AbortSignal): void {
  if (signal?.aborted) throw new CloudSaveError("存档或会员已切换，本次云端操作已取消");
}

function assertCompatibleRemote(local: SaveEnvelope, remote: CloudSaveRecord): void {
  if (local.state.runRules === 2 && remote.envelope.state.runRules === 1 && hasRunProgress(local.state)) {
    throw new SaveConflictError(remote, "本地已有新版探索进度，云端是旧版探索。请选择“下载云端”或“上传本地”，确认要保留的进度。");
  }
}

function hasRunProgress(state: GameState): boolean {
  const initial = createInitialState();
  return state.dirt > 0 || state.coreData > 0 || state.layerIndex > 0 || state.blockIndex > 0 || state.blockHealth !== initial.blockHealth || state.awaitingDescent || state.coresReached > 0 || state.sealedCaches > 0
    || [state.tools, state.workers, state.skills, state.research, state.inventory, state.runStats].some((values) => Object.values(values).some((value) => value > 0))
    || [state.discoveries, state.equipped, state.claimedContracts, state.badges, state.relicFragments].some((values) => values.length > 0)
    || state.terrain.some((tile, index) => tile.stage !== initial.terrain[index].stage || tile.health !== initial.terrain[index].health);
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
