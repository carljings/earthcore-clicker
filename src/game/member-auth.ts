interface CommonResult<T> { code: number; msg?: string; data?: T; }
interface LoginPayload {
  userId: number;
  accessToken: string;
  refreshToken?: string;
  expiresTime?: string;
  nickname?: string;
}
interface ProfilePayload { nickname?: string; phoneMasked?: string; }

export interface MemberSession {
  userId: number;
  accessToken: string;
  refreshToken?: string;
  expiresTime?: string;
  nickname?: string;
}

export class MemberAuthError extends Error { constructor(message: string, public readonly status = 0) { super(message); } }

export class MemberAuthClient {
  readonly configured: boolean;
  readonly localDevLogin: boolean;
  constructor(private readonly baseUrl: string, private readonly fetcher: typeof fetch = (input, init) => fetch(input, init), private readonly tenantId = "1") { this.baseUrl = baseUrl.replace(/\/$/u, ""); this.configured = /^https?:\/\//u.test(this.baseUrl); this.localDevLogin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/u.test(this.baseUrl); }

  async login(mobile: string, password: string): Promise<MemberSession> {
    this.assertConfigured();
    const response = await this.fetcher(`${this.baseUrl}/member/auth/login`, { method: "POST", headers: this.jsonHeaders(), body: JSON.stringify({ mobile: mobile.trim(), password }) });
    return this.readSession(response);
  }

  async devLogin(identity: string): Promise<MemberSession> {
    this.assertConfigured(); if (!this.localDevLogin) throw new MemberAuthError("本地测试登录只允许连接 localhost");
    const value = identity.trim(), query = /^\d+$/u.test(value) ? `userId=${encodeURIComponent(value)}` : `nickname=${encodeURIComponent(value)}`;
    const response = await this.fetcher(`${this.baseUrl}/social/auth/dev-login?${query}`, { method: "POST", headers: { "tenant-id": this.tenantId, Accept: "application/json" } });
    return this.readSession(response);
  }

  async profile(accessToken: string): Promise<ProfilePayload | null> {
    const response = await this.fetcher(`${this.baseUrl}/social/user/me`, { headers: this.authHeaders(accessToken) });
    const result = await readResult<ProfilePayload | null>(response);
    if (!response.ok || result.code !== 0) throw new MemberAuthError(result.msg || "读取会员资料失败", response.status);
    return result.data ?? null;
  }

  async logout(accessToken: string): Promise<void> {
    if (!accessToken) return;
    const response = await this.fetcher(`${this.baseUrl}/member/auth/logout`, { method: "POST", headers: this.authHeaders(accessToken) });
    const result = await readResult<boolean>(response);
    if (!response.ok || result.code !== 0) throw new MemberAuthError(result.msg || "退出登录失败", response.status);
  }

  private async readSession(response: Response): Promise<MemberSession> {
    const result = await readResult<LoginPayload>(response), data = result.data;
    if (!response.ok || result.code !== 0 || !data?.accessToken || !Number.isSafeInteger(data.userId)) throw new MemberAuthError(result.msg || "登录失败", response.status);
    return { userId: data.userId, accessToken: data.accessToken, refreshToken: data.refreshToken, expiresTime: data.expiresTime, nickname: data.nickname };
  }

  private authHeaders(accessToken: string): Record<string, string> { return { Authorization: `Bearer ${accessToken}`, "tenant-id": this.tenantId, Accept: "application/json" }; }
  private jsonHeaders(): Record<string, string> { return { "Content-Type": "application/json", "tenant-id": this.tenantId, Accept: "application/json" }; }
  private assertConfigured(): void { if (!this.configured) throw new MemberAuthError("尚未配置芋道 App API"); }
}

async function readResult<T>(response: Response): Promise<CommonResult<T>> {
  try { return await response.json() as CommonResult<T>; }
  catch { throw new MemberAuthError(`会员接口返回了无法解析的响应（${response.status}）`, response.status); }
}
