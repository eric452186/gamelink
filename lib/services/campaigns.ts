import { getDb, writeTx } from "@/lib/db";
import { SEGMENT_LABEL, type Segment } from "@/lib/domain/catalog";
import { Errors } from "@/lib/errors";
import { membersInSegment } from "./crm";
import { audit } from "./users";

export interface CampaignRow {
  id: number;
  title: string;
  message: string;
  segment: Segment;
  coupon_enabled: number;
  expires_at: string;
  status: "DRAFT" | "SENT";
  recipient_count: number;
  created_by: number;
  created_at: string;
  sent_at: string | null;
}

export interface CampaignStats {
  id: number;
  title: string;
  message: string;
  segment: Segment;
  segmentLabel: string;
  couponEnabled: boolean;
  expiresAt: string;
  status: "DRAFT" | "SENT";
  createdAt: string;
  sentAt: string | null;
  recipients: number;
  read: number;
  clicked: number;
  couponOrders: number;
  couponUsers: number;
  /** 用券會員 / 發送會員；分母 0 時為 null（顯示 N/A） */
  conversionRate: number | null;
  readRate: number | null;
}

/** 預覽目前符合條件的人數（送出時會重新計算一次）。 */
export function previewAudience(segment: Segment, now: Date = new Date()) {
  const members = membersInSegment(segment, now);
  return {
    segment,
    label: SEGMENT_LABEL[segment],
    count: members.length,
    sample: members.slice(0, 5).map((m) => m.displayName),
  };
}

export function createCampaign(
  adminId: number,
  input: { title: string; message: string; segment: Segment; couponEnabled: boolean; expiresAt: string },
  now: Date = new Date(),
): CampaignStats {
  const expires = new Date(input.expiresAt);
  if (Number.isNaN(expires.getTime()) || expires.getTime() <= now.getTime()) {
    throw Errors.badRequest("有效期限必須晚於現在");
  }
  const db = getDb();
  const id = writeTx(db, () => {
    const res = db
      .prepare(
        `INSERT INTO campaigns (title, message, segment, coupon_enabled, expires_at, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
      )
      .run(input.title, input.message, input.segment, input.couponEnabled ? 1 : 0, expires.toISOString(), adminId, now.toISOString());
    const campaignId = Number(res.lastInsertRowid);
    audit(db, { actorId: adminId, action: "CAMPAIGN_CREATE", targetType: "campaign", targetId: campaignId, metadata: { segment: input.segment, coupon: input.couponEnabled }, now });
    return campaignId;
  });
  return getCampaignStats(id);
}

/**
 * 送出活動：交易內重新計算受眾並寫入收件快照（campaign_recipients）。
 * UNIQUE(campaign_id, user_id) 確保每活動每會員只發一次；再次送出只會補發給「新符合條件」的會員。
 */
export function sendCampaign(adminId: number, campaignId: number, now: Date = new Date()) {
  const db = getDb();
  return writeTx(db, () => {
    const c = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(campaignId) as CampaignRow | undefined;
    if (!c) throw Errors.notFound("找不到此活動");
    if (Date.parse(c.expires_at) <= now.getTime()) throw Errors.rule(400, "CAMPAIGN_EXPIRED", "活動已過期，無法送出");
    const audience = membersInSegment(c.segment, now, db);
    const insert = db.prepare(
      "INSERT OR IGNORE INTO campaign_recipients (campaign_id, user_id, delivered_at) VALUES (?, ?, ?)",
    );
    let delivered = 0;
    for (const m of audience) delivered += insert.run(c.id, m.id, now.toISOString()).changes;
    const total = db.prepare("SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = ?").pluck().get(c.id) as number;
    db.prepare("UPDATE campaigns SET status = 'SENT', sent_at = COALESCE(sent_at, ?), recipient_count = ? WHERE id = ?").run(
      now.toISOString(),
      total,
      c.id,
    );
    audit(db, { actorId: adminId, action: "CAMPAIGN_SEND", targetType: "campaign", targetId: c.id, metadata: { newlyDelivered: delivered, total }, now });
    return { campaignId: c.id, newlyDelivered: delivered, totalRecipients: total, matchedNow: audience.length };
  });
}

export function getCampaignStats(campaignId: number): CampaignStats {
  const found = listCampaigns().find((c) => c.id === campaignId);
  if (!found) throw Errors.notFound("找不到此活動");
  return found;
}

export function listCampaigns(): CampaignStats[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*,
         (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id) AS recipients,
         (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.read_at IS NOT NULL) AS read_count,
         (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.clicked_at IS NOT NULL) AS clicked_count,
         (SELECT COUNT(*) FROM orders o JOIN campaign_recipients r ON r.id = o.coupon_id
            WHERE r.campaign_id = c.id AND o.status = 'COMPLETED') AS coupon_orders,
         (SELECT COUNT(DISTINCT r.user_id) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.coupon_used_at IS NOT NULL) AS coupon_users
       FROM campaigns c ORDER BY c.created_at DESC, c.id DESC`,
    )
    .all() as (CampaignRow & { recipients: number; read_count: number; clicked_count: number; coupon_orders: number; coupon_users: number })[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    segment: r.segment,
    segmentLabel: SEGMENT_LABEL[r.segment],
    couponEnabled: r.coupon_enabled === 1,
    expiresAt: r.expires_at,
    status: r.status,
    createdAt: r.created_at,
    sentAt: r.sent_at,
    recipients: r.recipients,
    read: r.read_count,
    clicked: r.clicked_count,
    couponOrders: r.coupon_orders,
    couponUsers: r.coupon_users,
    conversionRate: r.recipients > 0 ? r.coupon_users / r.recipients : null,
    readRate: r.recipients > 0 ? r.read_count / r.recipients : null,
  }));
}

export interface NotificationView {
  id: number;
  campaignId: number;
  title: string;
  message: string;
  deliveredAt: string;
  readAt: string | null;
  clickedAt: string | null;
  coupon: null | { status: "AVAILABLE" | "USED" | "EXPIRED"; expiresAt: string; usedAt: string | null };
}

/** 玩家的站內通知（只看得到寄給自己的快照）。 */
export function listNotifications(userId: number, now: Date = new Date(), limit = 20): NotificationView[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.id, r.campaign_id, r.delivered_at, r.read_at, r.clicked_at, r.coupon_used_at,
              c.title, c.message, c.coupon_enabled, c.expires_at
       FROM campaign_recipients r JOIN campaigns c ON c.id = r.campaign_id
       WHERE r.user_id = ? ORDER BY r.delivered_at DESC, r.id DESC LIMIT ?`,
    )
    .all(userId, limit) as {
    id: number;
    campaign_id: number;
    delivered_at: string;
    read_at: string | null;
    clicked_at: string | null;
    coupon_used_at: string | null;
    title: string;
    message: string;
    coupon_enabled: number;
    expires_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    campaignId: r.campaign_id,
    title: r.title,
    message: r.message,
    deliveredAt: r.delivered_at,
    readAt: r.read_at,
    clickedAt: r.clicked_at,
    coupon:
      r.coupon_enabled === 1
        ? {
            status: r.coupon_used_at ? "USED" : Date.parse(r.expires_at) <= now.getTime() ? "EXPIRED" : "AVAILABLE",
            expiresAt: r.expires_at,
            usedAt: r.coupon_used_at,
          }
        : null,
  }));
}

export function unreadNotificationCount(userId: number): number {
  return getDb()
    .prepare("SELECT COUNT(*) FROM campaign_recipients WHERE user_id = ? AND read_at IS NULL")
    .pluck()
    .get(userId) as number;
}

/** 標記已讀或點擊（只能操作自己的通知；點擊同時視為已讀）。 */
export function markNotification(userId: number, recipientId: number, kind: "read" | "click", now: Date = new Date()) {
  const db = getDb();
  return writeTx(db, () => {
    const row = db.prepare("SELECT id, user_id FROM campaign_recipients WHERE id = ?").get(recipientId) as
      | { id: number; user_id: number }
      | undefined;
    if (!row || row.user_id !== userId) throw Errors.notFound("找不到此通知");
    const iso = now.toISOString();
    db.prepare("UPDATE campaign_recipients SET read_at = COALESCE(read_at, ?) WHERE id = ?").run(iso, recipientId);
    if (kind === "click") {
      db.prepare("UPDATE campaign_recipients SET clicked_at = COALESCE(clicked_at, ?) WHERE id = ?").run(iso, recipientId);
    }
    return db.prepare("SELECT id, read_at AS readAt, clicked_at AS clickedAt FROM campaign_recipients WHERE id = ?").get(recipientId) as {
      id: number;
      readAt: string | null;
      clickedAt: string | null;
    };
  });
}
