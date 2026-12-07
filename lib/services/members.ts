import { getDb, writeTx } from "@/lib/db";
import type { Category } from "@/lib/domain/catalog";
import { xpProgress } from "@/lib/domain/levels";
import { Errors } from "@/lib/errors";
import { getMembershipAsset, publicAsset } from "./assets";
import { listLedger } from "./ledger";
import { isVipActive, memberNumber, requireUserRow, toSessionUser } from "./users";

/** 會員卡、等級、VIP、積分等總覽（/api/me、/api/membership、dashboard 共用）。 */
export function getMembershipOverview(userId: number, now: Date = new Date()) {
  const db = getDb();
  const user = requireUserRow(db, userId);
  if (user.role !== "PLAYER") throw Errors.forbidden("此功能僅限玩家帳號使用");
  const card = getMembershipAsset(db, userId);
  const collectionCount = db
    .prepare("SELECT COUNT(*) FROM assets WHERE user_id = ? AND kind <> 'MEMBERSHIP'")
    .pluck()
    .get(userId) as number;
  return {
    user: toSessionUser(user),
    memberNumber: memberNumber(user.id),
    progress: xpProgress(user.xp),
    vip: {
      active: isVipActive(user.vip_expires_at, now),
      expiresAt: user.vip_expires_at,
    },
    card: card ? publicAsset(card) : null,
    collectionCount,
  };
}

export function updatePreferences(
  userId: number,
  input: { displayName?: string; preferenceCategory?: Category | null },
  now: Date = new Date(),
) {
  const db = getDb();
  return writeTx(db, () => {
    const user = requireUserRow(db, userId);
    db.prepare("UPDATE users SET display_name = ?, preference_category = ? WHERE id = ?").run(
      input.displayName ?? user.display_name,
      input.preferenceCategory === undefined ? user.preference_category : input.preferenceCategory,
      userId,
    );
    void now;
    return toSessionUser(requireUserRow(db, userId));
  });
}

export function getPointsHistory(userId: number, limit = 50) {
  return listLedger(getDb(), userId, limit).map((r) => ({
    id: r.id,
    delta: r.delta,
    balanceAfter: r.balance_after,
    xpDelta: r.xp_delta,
    xpAfter: r.xp_after,
    reason: r.reason,
    description: r.description,
    createdAt: r.created_at,
  }));
}
