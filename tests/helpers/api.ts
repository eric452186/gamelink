import { NextRequest } from "next/server";
import { hashPassword } from "@/lib/auth/crypto";
import { createSession } from "@/lib/auth/session";
import { getDb, writeTx } from "@/lib/db";
import { createPlayerRecord } from "@/lib/services/auth";

export const ORIGIN = "http://localhost:3000";

type ReqOptions = {
  body?: unknown;
  token?: string | null;
  origin?: string | null;
  rawBody?: string;
  headers?: Record<string, string>;
};

/** 建立與瀏覽器同源的 NextRequest（預設帶 Origin，模擬前端 fetch）。 */
export function makeReq(method: string, url: string, opts: ReqOptions = {}): NextRequest {
  const headers = new Headers({ host: "localhost:3000" });
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin) headers.set("origin", origin);
  if (opts.body !== undefined || opts.rawBody !== undefined) headers.set("content-type", "application/json");
  if (opts.token) headers.set("cookie", `gamelink_session=${opts.token}`);
  for (const [k, v] of Object.entries(opts.headers ?? {})) headers.set(k, v);
  return new NextRequest(`${ORIGIN}${url}`, {
    method,
    headers,
    body: opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
  });
}

export function ctx<P extends Record<string, string>>(params: P = {} as P) {
  return { params: Promise.resolve(params) };
}

export interface JsonResult<T> {
  status: number;
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
}

export async function json<T = unknown>(res: Response): Promise<JsonResult<T>> {
  const body = (await res.json()) as { data: T; error: JsonResult<T>["error"] };
  return { status: res.status, data: body.data, error: body.error };
}

export function sessionTokenFrom(res: Response): string | null {
  const raw = res.headers.get("set-cookie") ?? "";
  const m = /gamelink_session=([^;]*)/.exec(raw);
  return m && m[1] ? m[1] : null;
}

let seq = 0;
const hashCache = new Map<string, string>();

/** 直接在 DB 建立玩家並取得 session token（測試用，與註冊流程共用 createPlayerRecord）。 */
export async function createPlayer(
  opts: {
    email?: string;
    name?: string;
    password?: string;
    now?: Date;
    xp?: number;
    points?: number;
    preference?: "WEAPON_SKIN" | "CHARACTER_SKIN" | "BADGE" | null;
  } = {},
): Promise<{ id: number; email: string; token: string; password: string }> {
  seq += 1;
  const email = opts.email ?? `tester${seq}-${Date.now()}@example.test`;
  const password = opts.password ?? "Passw0rd!x";
  if (!hashCache.has(password)) hashCache.set(password, await hashPassword(password));
  const now = opts.now ?? new Date();
  const db = getDb();
  return writeTx(db, () => {
    const id = createPlayerRecord(
      db,
      {
        email,
        passwordHash: hashCache.get(password)!,
        displayName: opts.name ?? `測試玩家${seq}`,
        preferenceCategory: opts.preference ?? null,
      },
      now,
    );
    if (opts.xp !== undefined || opts.points !== undefined) {
      // 測試用捷徑：直接設定起始值，並寫入一筆對應的帳本紀錄維持一致
      const points = opts.points ?? 0;
      const xp = opts.xp ?? 0;
      db.prepare("UPDATE users SET points = ?, xp = ? WHERE id = ?").run(points, xp, id);
      db.prepare(
        `INSERT INTO points_ledger (user_id, delta, balance_after, xp_delta, xp_after, reason, source_type, source_id, description, created_at)
         VALUES (?, ?, ?, ?, ?, 'TASK_REWARD', 'TASK_CLAIM', ?, '測試起始值', ?)`,
      ).run(id, points, points, xp, xp, `test-${id}`, now.toISOString());
    }
    // session 以真實現在時間建立：玩家可「註冊於過去」，但 token 仍需在 API 測試時有效
    const { token } = createSession(db, id, new Date());
    return { id, email, token, password };
  });
}

export async function createAdmin(now: Date = new Date()): Promise<{ id: number; token: string }> {
  const db = getDb();
  const hash = await hashPassword("Admin1234!x");
  seq += 1;
  const id = Number(
    db
      .prepare("INSERT INTO users (email, password_hash, display_name, role, created_at) VALUES (?, ?, ?, 'ADMIN', ?)")
      .run(`admin${seq}-${Date.now()}@example.test`, hash, "測試管理員", now.toISOString()).lastInsertRowid,
  );
  return { id, token: createSession(db, id, new Date()).token };
}

export function productIdBySku(sku: string): number {
  const id = getDb().prepare("SELECT id FROM products WHERE sku = ?").pluck().get(sku) as number | undefined;
  if (!id) throw new Error(`找不到商品 ${sku}`);
  return id;
}

export function stockOf(sku: string): number {
  return getDb().prepare("SELECT stock_remaining FROM products WHERE sku = ?").pluck().get(sku) as number;
}

export function userRow(id: number): { points: number; xp: number; vip_expires_at: string | null } {
  return getDb().prepare("SELECT points, xp, vip_expires_at FROM users WHERE id = ?").get(id) as {
    points: number;
    xp: number;
    vip_expires_at: string | null;
  };
}

export function count(sql: string, ...args: unknown[]): number {
  return getDb().prepare(sql).pluck().get(...args) as number;
}

let keySeq = 0;
export function key(prefix = "test"): string {
  keySeq += 1;
  return `${prefix}-${process.pid}-${Date.now()}-${keySeq}`;
}

/** 帳本加總必須等於使用者目前的積分與 XP */
export function ledgerMismatches(): { id: number; points: number; sumDelta: number; xp: number; sumXp: number }[] {
  return getDb()
    .prepare(
      `SELECT u.id, u.points, COALESCE(SUM(l.delta), 0) AS sumDelta, u.xp, COALESCE(SUM(l.xp_delta), 0) AS sumXp
       FROM users u LEFT JOIN points_ledger l ON l.user_id = u.id GROUP BY u.id
       HAVING u.points <> COALESCE(SUM(l.delta), 0) OR u.xp <> COALESCE(SUM(l.xp_delta), 0)`,
    )
    .all() as { id: number; points: number; sumDelta: number; xp: number; sumXp: number }[];
}
