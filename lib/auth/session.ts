import type { DB } from "@/lib/db";
import { DAY_MS } from "@/lib/time";
import type { UserRow } from "@/lib/services/users";
import { generateToken, sha256Hex } from "./crypto";

export const SESSION_COOKIE = "gamelink_session";
export const SESSION_TTL_MS = 7 * DAY_MS;

export function createSession(db: DB, userId: number, now: Date): { token: string; expiresAt: Date } {
  const token = generateToken(32);
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    sha256Hex(token),
    userId,
    expiresAt.toISOString(),
    now.toISOString(),
  );
  return { token, expiresAt };
}

/** 依 cookie 中的 token 找出有效 session 的使用者（已撤銷或過期者回傳 null）。 */
export function findSessionUser(db: DB, token: string | undefined | null, now: Date): UserRow | null {
  if (!token || token.length < 20 || token.length > 200) return null;
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
    )
    .get(sha256Hex(token), now.toISOString()) as UserRow | undefined;
  return row ?? null;
}

export function revokeSession(db: DB, token: string | undefined | null, now: Date): void {
  if (!token) return;
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL").run(
    now.toISOString(),
    sha256Hex(token),
  );
}

export function sessionCookieOptions(secure: boolean, expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    expires: expiresAt,
  };
}

/** production 且請求為 HTTPS 時才加上 Secure（localhost http 展示時仍可登入）。 */
export function shouldUseSecureCookie(req: Request): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto) return proto === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}
