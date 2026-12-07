import type { DB } from "@/lib/db";
import { Errors } from "@/lib/errors";

export type LedgerReason = "TASK_REWARD" | "POINTS_REDEMPTION" | "PURCHASE_REWARD";
export type LedgerSource = "TASK_CLAIM" | "ORDER";

export interface LedgerRow {
  id: number;
  user_id: number;
  delta: number;
  balance_after: number;
  xp_delta: number;
  xp_after: number;
  reason: LedgerReason;
  source_type: LedgerSource;
  source_id: string;
  description: string;
  created_at: string;
}

/**
 * 每一次加扣積分／XP 都寫入 points_ledger（含前後餘額）。必須在呼叫端的交易中執行。
 * - 積分不可為負（不足時 409 INSUFFICIENT_POINTS，整筆交易回滾）。
 * - XP 只增不減（兌換不扣 XP）。
 * - UNIQUE(user_id, source_type, source_id, reason) 防止同一來源重複入帳。
 */
export function applyLedger(
  db: DB,
  entry: {
    userId: number;
    delta: number;
    xpDelta: number;
    reason: LedgerReason;
    sourceType: LedgerSource;
    sourceId: string | number;
    description: string;
    now: Date;
  },
): LedgerRow {
  if (!Number.isInteger(entry.delta) || !Number.isInteger(entry.xpDelta) || entry.xpDelta < 0) {
    throw new Error("ledger delta 必須為整數，且 XP 只能增加");
  }
  const user = db.prepare("SELECT points, xp FROM users WHERE id = ?").get(entry.userId) as
    | { points: number; xp: number }
    | undefined;
  if (!user) throw Errors.notFound("找不到會員");
  const balanceAfter = user.points + entry.delta;
  if (balanceAfter < 0) {
    throw Errors.conflict("INSUFFICIENT_POINTS", `積分不足：需要 ${-entry.delta}，目前只有 ${user.points}`);
  }
  const xpAfter = user.xp + entry.xpDelta;
  db.prepare("UPDATE users SET points = ?, xp = ? WHERE id = ?").run(balanceAfter, xpAfter, entry.userId);
  const result = db
    .prepare(
      `INSERT INTO points_ledger (user_id, delta, balance_after, xp_delta, xp_after, reason, source_type, source_id, description, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.userId,
      entry.delta,
      balanceAfter,
      entry.xpDelta,
      xpAfter,
      entry.reason,
      entry.sourceType,
      String(entry.sourceId),
      entry.description,
      entry.now.toISOString(),
    );
  return db.prepare("SELECT * FROM points_ledger WHERE id = ?").get(Number(result.lastInsertRowid)) as LedgerRow;
}

export function listLedger(db: DB, userId: number, limit = 50): LedgerRow[] {
  return db
    .prepare("SELECT * FROM points_ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .all(userId, limit) as LedgerRow[];
}

export const LEDGER_REASON_LABEL: Record<LedgerReason, string> = {
  TASK_REWARD: "任務獎勵",
  POINTS_REDEMPTION: "積分兌換",
  PURCHASE_REWARD: "消費回饋",
};
