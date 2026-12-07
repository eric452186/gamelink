import type { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { Errors } from "@/lib/http";
import { recordDailyActivity, requireUserRow, toSessionUser, type SessionUser } from "@/lib/services/users";
import { assertSameOrigin } from "./csrf";
import { SESSION_COOKIE, findSessionUser } from "./session";

/**
 * Route Handler 用的身分驗證：直接讀取 request cookie（不依賴 next/headers，方便整合測試）。
 * 角色與資源擁有者一律以伺服器端資料為準。
 */
export function getApiUser(req: NextRequest, now: Date = new Date()): SessionUser | null {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const db = getDb();
  const row = findSessionUser(db, token, now);
  if (!row) return null;
  if (row.role === "PLAYER" && recordDailyActivity(db, row.id, now)) {
    return toSessionUser(requireUserRow(db, row.id));
  }
  return toSessionUser(row);
}

type Options = { mutation?: boolean; now?: Date };

export function requireApiUser(req: NextRequest, opts: Options = {}): SessionUser {
  if (opts.mutation) assertSameOrigin(req);
  const user = getApiUser(req, opts.now);
  if (!user) throw Errors.unauthorized();
  return user;
}

export function requireApiPlayer(req: NextRequest, opts: Options = {}): SessionUser {
  const user = requireApiUser(req, opts);
  if (user.role !== "PLAYER") throw Errors.forbidden("此功能僅限玩家帳號使用");
  return user;
}

export function requireApiAdmin(req: NextRequest, opts: Options = {}): SessionUser {
  const user = requireApiUser(req, opts);
  if (user.role !== "ADMIN") throw Errors.forbidden("需要管理員權限");
  return user;
}
