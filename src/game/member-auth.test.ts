import { describe, expect, it, vi } from "vitest";
import { MemberAuthClient } from "./member-auth";

const ok = (data: unknown, status = 200, code = 0, msg = "") => new Response(JSON.stringify({ code, msg, data }), { status, headers: { "Content-Type": "application/json" } });

describe("Yudao member authentication client", () => {
  it("logs in with mobile and password without exposing credentials in the URL", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ userId: 9, accessToken: "token", refreshToken: "refresh", expiresTime: "2026-09-03T00:00:00" })), client = new MemberAuthClient("http://127.0.0.1:48080/app-api", fetcher);
    const session = await client.login("13800000000", "pass1234");
    expect(session).toMatchObject({ userId: 9, accessToken: "token" });
    expect(fetcher).toHaveBeenCalledWith("http://127.0.0.1:48080/app-api/member/auth/login", expect.objectContaining({ method: "POST", headers: expect.objectContaining({ "tenant-id": "1" }), body: JSON.stringify({ mobile: "13800000000", password: "pass1234" }) }));
  });

  it("uses the local-profile dev login only through its dedicated endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ userId: 10, accessToken: "dev-token", refreshToken: "dev-refresh", nickname: "本地玩家" })), client = new MemberAuthClient("http://127.0.0.1:48080/app-api", fetcher);
    await expect(client.devLogin("本地玩家")).resolves.toMatchObject({ nickname: "本地玩家" });
    expect(fetcher.mock.calls[0][0]).toBe("http://127.0.0.1:48080/app-api/social/auth/dev-login?nickname=%E6%9C%AC%E5%9C%B0%E7%8E%A9%E5%AE%B6");
  });

  it("can reuse an existing member id for cross-browser local testing", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok({ userId: 6, accessToken: "dev-token", refreshToken: "dev-refresh", nickname: "联调玩家" })), client = new MemberAuthClient("http://127.0.0.1:48080/app-api", fetcher);
    await client.devLogin("6");
    expect(fetcher.mock.calls[0][0]).toBe("http://127.0.0.1:48080/app-api/social/auth/dev-login?userId=6");
  });

  it("returns the backend error message without leaking the token", async () => {
    const client = new MemberAuthClient("http://127.0.0.1:48080/app-api", vi.fn<typeof fetch>().mockResolvedValue(ok(null, 401, 401, "手机号或密码错误")));
    await expect(client.login("13800000000", "wrong")).rejects.toThrow("手机号或密码错误");
  });
});
