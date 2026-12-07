import type { DB } from "@/lib/db";
import type { Category } from "@/lib/domain/catalog";
import { Errors } from "@/lib/errors";
import { taipeiDate } from "@/lib/time";

export type Role = "PLAYER" | "ADMIN";

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  display_name: string;
  role: Role;
  created_at: string;
  last_login_at: string | null;
  points: number;
  xp: number;
  vip_expires_at: string | null;
  preference_category: Category | null;
  wallet_address: string | null;
}

/** 對外（含前端）可見的使用者資料；不含密碼雜湊。 */
export interface SessionUser {
  id: number;
  email: string;
  displayName: string;
  role: Role;
  createdAt: string;
  lastLoginAt: string | null;
  points: number;
  xp: number;
  vipExpiresAt: string | null;
  preferenceCategory: Category | null;
  walletAddress: string | null;
}

export function toSessionUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    points: row.points,
    xp: row.xp,
    vipExpiresAt: row.vip_expires_at,
    preferenceCategory: row.preference_category,
    walletAddress: row.wallet_address,
  };
}

export function getUserRow(db: DB, userId: number): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | undefined;
}

export function requireUserRow(db: DB, userId: number): UserRow {
  const row = getUserRow(db, userId);
  if (!row) throw Errors.notFound("找不到會員");
  return row;
}

export function isVipActive(vipExpiresAt: string | null, now: Date): boolean {
  return Boolean(vipExpiresAt && Date.parse(vipExpiresAt) > now.getTime());
}

/** 會員編號（顯示用，非 tokenId） */
export function memberNumber(userId: number): string {
  return `GL-${String(userId).padStart(6, "0")}`;
}

/**
 * 記錄有效登入（每個台北日期一筆）。第一次出現於當天時同步更新 last_login_at。
 * 回傳是否為當日第一次。
 */
export function recordDailyActivity(db: DB, userId: number, now: Date): boolean {
  const iso = now.toISOString();
  const result = db
    .prepare("INSERT OR IGNORE INTO daily_activity (user_id, local_date, first_seen_at) VALUES (?, ?, ?)")
    .run(userId, taipeiDate(now), iso);
  if (result.changes > 0) {
    db.prepare(
      "UPDATE users SET last_login_at = ? WHERE id = ? AND (last_login_at IS NULL OR last_login_at < ?)",
    ).run(iso, userId, iso);
    return true;
  }
  return false;
}

export function audit(
  db: DB,
  entry: { actorId: number | null; action: string; targetType: string; targetId?: string | number | null; metadata?: Record<string, unknown>; now: Date },
): void {
  db.prepare(
    "INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(
    entry.actorId,
    entry.action,
    entry.targetType,
    entry.targetId === undefined || entry.targetId === null ? null : String(entry.targetId),
    entry.metadata ? JSON.stringify(entry.metadata) : null,
    entry.now.toISOString(),
  );
}
