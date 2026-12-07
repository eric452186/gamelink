import os from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as me } from "@/app/api/me/route";
import { PATCH as preferences } from "@/app/api/me/preferences/route";
import { sha256Hex } from "@/lib/auth/crypto";
import { findSessionUser } from "@/lib/auth/session";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { registerPlayer } from "@/lib/services/auth";
import { count, ctx, json, makeReq, sessionTokenFrom } from "../helpers/api";

type UserData = { user: { id: number; email: string; role: string; points: number; xp: number; displayName: string } };

const body = (over: Record<string, unknown> = {}) => ({
  email: "  Hero@Example.test ",
  password: "Passw0rd!x",
  displayName: "勇者小明",
  ...over,
});

beforeAll(() => {
  closeDb(); // 每個測試檔從全新的記憶體資料庫開始
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("註冊", () => {
  it("建立 PLAYER：0 積分、0 XP、青銅，並發放模擬會員卡；cookie 為 HttpOnly + SameSite=Lax", async () => {
    const res = await register(makeReq("POST", "/api/auth/register", { body: body() }), ctx());
    const { status, data } = await json<UserData>(res);
    expect(status).toBe(201);
    expect(data.user).toMatchObject({ email: "hero@example.test", role: "PLAYER", points: 0, xp: 0 });
    expect(JSON.stringify(data)).not.toMatch(/password/i);

    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/gamelink_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Secure/i); // 本機 http 開發

    const card = getDb()
      .prepare("SELECT status, mock_id, token_id FROM assets WHERE user_id = ? AND kind = 'MEMBERSHIP'")
      .get(data.user.id) as { status: string; mock_id: string; token_id: string | null };
    expect(card.status).toBe("MOCK_ISSUED");
    expect(card.mock_id).toMatch(/^MOCK-MEM-\d{6}$/);
    expect(card.token_id).toBeNull(); // 模擬卡不假造 tokenId
  });

  it("只儲存 session token 的雜湊與 bcrypt 密碼雜湊", async () => {
    const res = await register(makeReq("POST", "/api/auth/register", { body: body({ email: "hash@example.test" }) }), ctx());
    const token = sessionTokenFrom(res)!;
    const hashes = getDb().prepare("SELECT token_hash FROM sessions").pluck().all() as string[];
    expect(hashes).not.toContain(token);
    expect(hashes).toContain(sha256Hex(token));
    const pw = getDb().prepare("SELECT password_hash FROM users WHERE email = ?").pluck().get("hash@example.test") as string;
    expect(pw.startsWith("$2")).toBe(true);
    expect(pw).not.toContain("Passw0rd");
  });

  it("重複 email（大小寫、空白不同）回 409", async () => {
    const res = await register(makeReq("POST", "/api/auth/register", { body: body({ email: "HERO@example.TEST" }) }), ctx());
    const { status, error } = await json(res);
    expect(status).toBe(409);
    expect(error?.code).toBe("EMAIL_TAKEN");
  });

  it("夾帶 role／points 等欄位一律 400，且不建立帳號", async () => {
    const before = count("SELECT COUNT(*) FROM users");
    for (const extra of [{ role: "ADMIN" }, { points: 99999 }, { xp: 1500 }]) {
      const res = await register(
        makeReq("POST", "/api/auth/register", { body: body({ email: `evil${Object.keys(extra)[0]}@example.test`, ...extra }) }),
        ctx(),
      );
      expect(res.status).toBe(400);
    }
    expect(count("SELECT COUNT(*) FROM users")).toBe(before);
    expect(count("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'")).toBe(0);
  });

  it("弱密碼與格式錯誤回 400 並附欄位說明", async () => {
    const res = await register(makeReq("POST", "/api/auth/register", { body: body({ email: "weak@example.test", password: "short" }) }), ctx());
    const { status, error } = await json(res);
    expect(status).toBe(400);
    expect(error?.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(error?.details)).toBe(true);

    const bad = await register(makeReq("POST", "/api/auth/register", { rawBody: "{not json" }), ctx());
    expect(bad.status).toBe(400);
  });
});

describe("登入、登出與 session", () => {
  it("錯誤密碼與不存在的帳號都回 401（訊息相同，不洩漏帳號是否存在）", async () => {
    const wrong = await json(await login(makeReq("POST", "/api/auth/login", { body: { email: "hero@example.test", password: "Wrong1234" } }), ctx()));
    const ghost = await json(await login(makeReq("POST", "/api/auth/login", { body: { email: "ghost@example.test", password: "Wrong1234" } }), ctx()));
    expect(wrong.status).toBe(401);
    expect(ghost.status).toBe(401);
    expect(wrong.error?.message).toBe(ghost.error?.message);
  });

  it("正確登入取得新 session，可讀取 /api/me；登出後同一 token 一律 401", async () => {
    const res = await login(makeReq("POST", "/api/auth/login", { body: { email: "Hero@example.test", password: "Passw0rd!x" } }), ctx());
    expect(res.status).toBe(200);
    const token = sessionTokenFrom(res)!;
    expect(token.length).toBeGreaterThan(30);

    const meRes = await json<UserData>(await me(makeReq("GET", "/api/me", { token }), ctx()));
    expect(meRes.status).toBe(200);
    expect(meRes.data.user.email).toBe("hero@example.test");

    const out = await logoutRoute(makeReq("POST", "/api/auth/logout", { token }), ctx());
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie") ?? "").toMatch(/Max-Age=0/i);

    const after = await me(makeReq("GET", "/api/me", { token }), ctx());
    expect(after.status).toBe(401);
  });

  it("未登入、亂碼 token 都是 401", async () => {
    expect((await me(makeReq("GET", "/api/me"), ctx())).status).toBe(401);
    expect((await me(makeReq("GET", "/api/me", { token: "x".repeat(43) }), ctx())).status).toBe(401);
  });

  it("連續 5 次失敗後即使密碼正確也回 429（基本速率限制）", async () => {
    await register(makeReq("POST", "/api/auth/register", { body: body({ email: "limit@example.test" }) }), ctx());
    for (let i = 0; i < 5; i += 1) {
      const r = await login(makeReq("POST", "/api/auth/login", { body: { email: "limit@example.test", password: `Nope${i}xx1` } }), ctx());
      expect(r.status).toBe(401);
    }
    const blocked = await json(await login(makeReq("POST", "/api/auth/login", { body: { email: "limit@example.test", password: "Passw0rd!x" } }), ctx()));
    expect(blocked.status).toBe(429);
    expect(blocked.error?.code).toBe("RATE_LIMITED");
  });

  it("跨站來源的登入／註冊／登出請求被拒（Origin 檢查）", async () => {
    const evil = { origin: "https://evil.example" };
    expect((await login(makeReq("POST", "/api/auth/login", { ...evil, body: { email: "hero@example.test", password: "Passw0rd!x" } }), ctx())).status).toBe(403);
    expect((await register(makeReq("POST", "/api/auth/register", { ...evil, body: body({ email: "csrf@example.test" }) }), ctx())).status).toBe(403);
    expect((await logoutRoute(makeReq("POST", "/api/auth/logout", { origin: null }), ctx())).status).toBe(403);
    // 沒有 Origin 但瀏覽器標示同源（Sec-Fetch-Site）時允許
    const sameSite = await login(
      makeReq("POST", "/api/auth/login", { origin: null, headers: { "sec-fetch-site": "same-origin" }, body: { email: "hero@example.test", password: "Passw0rd!x" } }),
      ctx(),
    );
    expect(sameSite.status).toBe(200);
  });

  it("production + HTTPS 時 cookie 加上 Secure", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await login(
      makeReq("POST", "/api/auth/login", { headers: { "x-forwarded-proto": "https" }, body: { email: "hero@example.test", password: "Passw0rd!x" } }),
      ctx(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").toMatch(/Secure/i);
  });
});

describe("個人設定", () => {
  it("可改暱稱與喜好分類，但不能夾帶 role", async () => {
    const res = await login(makeReq("POST", "/api/auth/login", { body: { email: "hero@example.test", password: "Passw0rd!x" } }), ctx());
    const token = sessionTokenFrom(res)!;
    const bad = await preferences(makeReq("PATCH", "/api/me/preferences", { token, body: { role: "ADMIN" } }), ctx());
    expect(bad.status).toBe(400);
    const good = await json<UserData & { user: { preferenceCategory: string } }>(
      await preferences(makeReq("PATCH", "/api/me/preferences", { token, body: { displayName: "勇者阿明", preferenceCategory: "BADGE" } }), ctx()),
    );
    expect(good.status).toBe(200);
    expect(good.data.user).toMatchObject({ displayName: "勇者阿明", preferenceCategory: "BADGE", role: "PLAYER" });
  });
});

describe("資料持久化（重新開啟資料庫後仍在）", () => {
  it("使用作業系統暫存目錄中的獨立 SQLite 檔，關閉再開啟後帳號與 session 仍有效、migration 不重跑", async () => {
    const file = path.join(os.tmpdir(), `gamelink-vitest-${process.pid}-${Date.now()}.sqlite`);
    vi.stubEnv("DATABASE_PATH", file);
    closeDb();
    try {
      const result = await registerPlayer({ email: "persist@example.test", password: "Passw0rd!x", displayName: "持久玩家" });
      closeDb(); // 模擬伺服器重啟
      const db = getDb();
      expect(db.prepare("SELECT COUNT(*) FROM users WHERE email = ?").pluck().get("persist@example.test")).toBe(1);
      expect(findSessionUser(db, result.token, new Date())?.email).toBe("persist@example.test");
      expect(runMigrations(db)).toEqual([]); // 沒有待執行 migration，也不會清除資料
    } finally {
      closeDb();
      vi.unstubAllEnvs();
      closeDb();
    }
  });
});
