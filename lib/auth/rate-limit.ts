import type { DB } from "@/lib/db";
import { Errors } from "@/lib/errors";

/** 基本登入速率限制（存在 SQLite，重啟後仍有效）。 */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILS_PER_ACCOUNT = 5;
export const MAX_FAILS_PER_IP = 30;

export function assertLoginAllowed(db: DB, email: string, ip: string, now: Date): void {
  const since = new Date(now.getTime() - LOGIN_WINDOW_MS).toISOString();
  const perAccount = db
    .prepare("SELECT COUNT(*) FROM login_attempts WHERE email = ? AND ip = ? AND success = 0 AND created_at > ?")
    .pluck()
    .get(email, ip, since) as number;
  if (perAccount >= MAX_FAILS_PER_ACCOUNT) {
    throw Errors.tooMany("登入失敗次數過多，請 15 分鐘後再試");
  }
  const perIp = db
    .prepare("SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND success = 0 AND created_at > ?")
    .pluck()
    .get(ip, since) as number;
  if (perIp >= MAX_FAILS_PER_IP) {
    throw Errors.tooMany("此網路位址登入失敗次數過多，請稍後再試");
  }
}

export function recordLoginAttempt(db: DB, email: string, ip: string, success: boolean, now: Date): void {
  db.prepare("INSERT INTO login_attempts (email, ip, success, created_at) VALUES (?, ?, ?, ?)").run(
    email,
    ip,
    success ? 1 : 0,
    now.toISOString(),
  );
  if (success) {
    db.prepare("DELETE FROM login_attempts WHERE email = ? AND ip = ? AND success = 0").run(email, ip);
  }
  // 清掉一天前的紀錄，避免資料表無限成長
  db.prepare("DELETE FROM login_attempts WHERE created_at < ?").run(
    new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
  );
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = req.headers.get("x-real-ip")?.trim();
  return (fwd || real || "local").slice(0, 64);
}
