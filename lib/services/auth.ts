import { burnPasswordCheck, hashPassword, normalizeEmail, verifyPassword } from "@/lib/auth/crypto";
import { assertLoginAllowed, recordLoginAttempt } from "@/lib/auth/rate-limit";
import { createSession, revokeSession } from "@/lib/auth/session";
import { getDb, writeTx, type DB } from "@/lib/db";
import type { Category } from "@/lib/domain/catalog";
import { AppError, Errors } from "@/lib/errors";
import { MEMBERSHIP_CARD, issueAsset } from "./assets";
import { recordDailyActivity, requireUserRow, toSessionUser, type SessionUser, type UserRow } from "./users";

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  preferenceCategory?: Category | null;
}

export interface AuthResult {
  user: SessionUser;
  token: string;
  expiresAt: Date;
}

/**
 * 建立玩家（必須在交易內）：PLAYER、0 積分、0 XP（青銅），並發放免費會員卡資格；註冊當下視為當日有效登入。
 * 註冊 API 與 seed 共用，確保 demo 資料與正式流程規則一致。
 */
export function createPlayerRecord(
  db: DB,
  input: { email: string; passwordHash: string; displayName: string; preferenceCategory?: Category | null },
  now: Date,
): number {
  const iso = now.toISOString();
  const result = db
    .prepare(
      `INSERT INTO users (email, password_hash, display_name, role, created_at, last_login_at, points, xp, preference_category)
       VALUES (?, ?, ?, 'PLAYER', ?, ?, 0, 0, ?)`,
    )
    .run(normalizeEmail(input.email), input.passwordHash, input.displayName.trim(), iso, iso, input.preferenceCategory ?? null);
  const userId = Number(result.lastInsertRowid);
  issueAsset(db, { userId, template: MEMBERSHIP_CARD, sourceType: "REGISTRATION", now });
  recordDailyActivity(db, userId, now);
  return userId;
}

/** 註冊：只能建立 PLAYER；同一交易內發放免費會員卡資格並建立 session。 */
export async function registerPlayer(input: RegisterInput, now: Date = new Date()): Promise<AuthResult> {
  const db = getDb();
  const email = normalizeEmail(input.email);
  const existing = db.prepare("SELECT 1 FROM users WHERE email = ?").get(email);
  if (existing) throw Errors.conflict("EMAIL_TAKEN", "此 Email 已經註冊過了");
  const passwordHash = await hashPassword(input.password);

  try {
    return writeTx(db, () => {
      const userId = createPlayerRecord(
        db,
        { email, passwordHash, displayName: input.displayName, preferenceCategory: input.preferenceCategory ?? null },
        now,
      );
      const session = createSession(db, userId, now);
      return { user: toSessionUser(requireUserRow(db, userId)), ...session };
    });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "SQLITE_CONSTRAINT_UNIQUE") throw Errors.conflict("EMAIL_TAKEN", "此 Email 已經註冊過了");
    throw e;
  }
}

export async function loginWithPassword(
  input: { email: string; password: string },
  ip: string,
  now: Date = new Date(),
): Promise<AuthResult> {
  const db = getDb();
  const email = normalizeEmail(input.email);
  assertLoginAllowed(db, email, ip, now);

  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  const valid = row ? await verifyPassword(input.password, row.password_hash) : (await burnPasswordCheck(input.password), false);
  if (!row || !valid) {
    recordLoginAttempt(db, email, ip, false, now);
    throw new AppError(401, "INVALID_CREDENTIALS", "Email 或密碼錯誤");
  }

  return writeTx(db, () => {
    recordLoginAttempt(db, email, ip, true, now);
    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now.toISOString(), row.id);
    if (row.role === "PLAYER") recordDailyActivity(db, row.id, now);
    const session = createSession(db, row.id, now);
    return { user: toSessionUser(requireUserRow(db, row.id)), ...session };
  });
}

export function logout(token: string | undefined | null, now: Date = new Date()): void {
  revokeSession(getDb(), token, now);
}
