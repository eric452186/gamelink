import { getDb, type DB } from "@/lib/db";
import {
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  SEGMENT_DEFINITION,
  SEGMENT_LABEL,
  cashRewardPoints,
  type Category,
  type Segment,
} from "@/lib/domain/catalog";
import { LEVELS, LEVEL_SQL_CASE, levelFromXp, type LevelCode } from "@/lib/domain/levels";
import { Errors } from "@/lib/errors";
import { DAY_MS, addDays, lastNDates, taipeiDate } from "@/lib/time";
import { listShopProducts, publicOrder, type OrderRow, type ShopProduct } from "./shop";
import { isVipActive } from "./users";

/** 分群定義集中在這裡（後台、行銷活動、測試共用）。分群可重疊。 */
export const SEGMENTS: Segment[] = ["NEW", "ACTIVE", "HIGH_VALUE", "AT_RISK", "VIP"];
export const HIGH_VALUE_THRESHOLD = 500;
export const NEW_MEMBER_DAYS = 7;
export const ACTIVE_DAYS = 7;
export const AT_RISK_DAYS = 14;

export interface PlayerStats {
  id: number;
  email: string;
  displayName: string;
  createdAt: string;
  lastLoginAt: string | null;
  points: number;
  xp: number;
  level: LevelCode;
  levelName: string;
  vipExpiresAt: string | null;
  isVip: boolean;
  preferenceCategory: Category | null;
  derivedPreference: Category | null;
  preferenceSource: "PROFILE" | "BEHAVIOR" | null;
  walletAddress: string | null;
  totalSpend: number;
  cashOrderCount: number;
  pointsOrderCount: number;
  assetCount: number;
  taskClaimCount: number;
  lastActiveDate: string | null;
  segments: Segment[];
}

interface RawStats {
  id: number;
  email: string;
  display_name: string;
  created_at: string;
  last_login_at: string | null;
  points: number;
  xp: number;
  vip_expires_at: string | null;
  preference_category: Category | null;
  wallet_address: string | null;
  total_spend: number;
  cash_orders: number;
  points_orders: number;
  asset_count: number;
  task_claims: number;
  last_active_date: string | null;
}

export function segmentsFor(
  p: { createdAt: string; lastLoginAt: string | null; lastActiveDate: string | null; totalSpend: number; vipExpiresAt: string | null },
  now: Date,
): Segment[] {
  const today = taipeiDate(now);
  const out: Segment[] = [];
  if (now.getTime() - Date.parse(p.createdAt) < NEW_MEMBER_DAYS * DAY_MS) out.push("NEW");
  if (p.lastActiveDate && p.lastActiveDate >= addDays(today, -(ACTIVE_DAYS - 1))) out.push("ACTIVE");
  if (p.totalSpend >= HIGH_VALUE_THRESHOLD) out.push("HIGH_VALUE");
  const lastSeen = Date.parse(p.lastLoginAt ?? p.createdAt);
  if (now.getTime() - lastSeen >= AT_RISK_DAYS * DAY_MS) out.push("AT_RISK");
  if (isVipActive(p.vipExpiresAt, now)) out.push("VIP");
  return out;
}

function categoryCounts(db: DB): Map<number, Map<Category, number>> {
  const rows = db
    .prepare("SELECT user_id, category, COUNT(*) AS n FROM assets WHERE category IS NOT NULL GROUP BY user_id, category")
    .all() as { user_id: number; category: Category; n: number }[];
  const map = new Map<number, Map<Category, number>>();
  for (const r of rows) {
    if (!map.has(r.user_id)) map.set(r.user_id, new Map());
    map.get(r.user_id)!.set(r.category, r.n);
  }
  return map;
}

/** 喜好：先用玩家自己設定的類別；沒有時依收藏/購買最多的類別；同分依固定順序（武器外觀→角色造型→徽章）。 */
export function derivePreference(explicit: Category | null, counts: Map<Category, number> | undefined) {
  if (explicit) return { category: explicit, source: "PROFILE" as const };
  if (!counts || counts.size === 0) return { category: null, source: null };
  let best: Category | null = null;
  let bestN = 0;
  for (const c of CATEGORY_ORDER) {
    const n = counts.get(c) ?? 0;
    if (n > bestN) {
      best = c;
      bestN = n;
    }
  }
  return { category: best, source: best ? ("BEHAVIOR" as const) : null };
}

export function loadPlayerStats(now: Date = new Date(), db: DB = getDb()): PlayerStats[] {
  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.created_at, u.last_login_at, u.points, u.xp, u.vip_expires_at,
              u.preference_category, u.wallet_address,
              COALESCE((SELECT SUM(paid_amount) FROM orders o WHERE o.user_id = u.id AND o.status = 'COMPLETED' AND o.price_type = 'TWD'), 0) AS total_spend,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status = 'COMPLETED' AND o.price_type = 'TWD') AS cash_orders,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status = 'COMPLETED' AND o.price_type = 'POINTS') AS points_orders,
              (SELECT COUNT(*) FROM assets a WHERE a.user_id = u.id) AS asset_count,
              (SELECT COUNT(*) FROM task_claims t WHERE t.user_id = u.id) AS task_claims,
              (SELECT MAX(local_date) FROM daily_activity d WHERE d.user_id = u.id) AS last_active_date
       FROM users u WHERE u.role = 'PLAYER' AND u.created_at <= ? ORDER BY u.id`,
    )
    .all(now.toISOString()) as RawStats[];
  const cats = categoryCounts(db);
  return rows.map((r) => {
    const level = levelFromXp(r.xp);
    const pref = derivePreference(r.preference_category, cats.get(r.id));
    const base = {
      createdAt: r.created_at,
      lastLoginAt: r.last_login_at,
      lastActiveDate: r.last_active_date,
      totalSpend: r.total_spend,
      vipExpiresAt: r.vip_expires_at,
    };
    return {
      id: r.id,
      email: r.email,
      displayName: r.display_name,
      createdAt: r.created_at,
      lastLoginAt: r.last_login_at,
      points: r.points,
      xp: r.xp,
      level: level.code,
      levelName: level.name,
      vipExpiresAt: r.vip_expires_at,
      isVip: isVipActive(r.vip_expires_at, now),
      preferenceCategory: r.preference_category,
      derivedPreference: pref.category,
      preferenceSource: pref.source,
      walletAddress: r.wallet_address,
      totalSpend: r.total_spend,
      cashOrderCount: r.cash_orders,
      pointsOrderCount: r.points_orders,
      assetCount: r.asset_count,
      taskClaimCount: r.task_claims,
      lastActiveDate: r.last_active_date,
      segments: segmentsFor(base, now),
    };
  });
}

export function membersInSegment(segment: Segment, now: Date = new Date(), db: DB = getDb()): PlayerStats[] {
  const all = loadPlayerStats(now, db);
  return segment === "ALL" ? all : all.filter((p) => p.segments.includes(segment));
}

// ---------------------------------------------------------------- 推薦

export interface Recommendation {
  product: ShopProduct;
  reasons: string[];
}

/** 個人化推薦：先篩可購買（符合等級/VIP、未持有、有庫存），再依偏好與熱門度排序，並附推薦理由。 */
export function getRecommendations(userId: number, now: Date = new Date(), limit = 3): Recommendation[] {
  const db = getDb();
  const stats = loadPlayerStats(now, db).find((p) => p.id === userId);
  if (!stats) throw Errors.notFound("找不到會員");
  const products = listShopProducts(userId, now);
  const pref = stats.derivedPreference;
  const rank = (p: ShopProduct) => [p.category === pref ? 0 : 1, -p.popularity, p.id];
  const sorter = (a: ShopProduct, b: ShopProduct) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i += 1) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0;
  };
  const primary = products.filter((p) => p.canPurchase).sort(sorter);
  const secondary = products.filter((p) => p.lockReason === "INSUFFICIENT_POINTS").sort(sorter);
  return [...primary, ...secondary].slice(0, limit).map((p) => {
    const reasons: string[] = [];
    if (pref && p.category === pref) {
      reasons.push(
        stats.preferenceSource === "PROFILE"
          ? `符合你設定的偏好「${CATEGORY_LABEL[pref]}」`
          : `依你的收藏紀錄，你偏好「${CATEGORY_LABEL[pref]}」`,
      );
    }
    if (p.popularity > 0) reasons.push(`熱門：已有 ${p.popularity} 位玩家取得`);
    if (p.minLevel !== "BRONZE" && p.minLevel === stats.level) reasons.push(`${p.minLevelName}專屬，你已解鎖`);
    if (p.priceType === "TWD") {
      reasons.push(
        p.vipPrice !== null
          ? `VIP 9 折價 NT$${p.vipPrice}，可得 ${cashRewardPoints(p.vipPrice)} 積分`
          : `購買可得 ${cashRewardPoints(p.priceAmount)} 積分與 XP`,
      );
    }
    if (p.lockReason === "INSUFFICIENT_POINTS") reasons.push(p.lockMessage ?? "再累積一些積分即可兌換");
    else if (p.priceType === "POINTS") reasons.push("你的積分足夠，可立即兌換");
    if (p.stockRemaining <= 10) reasons.push(`限量：剩 ${p.stockRemaining} 件`);
    return { product: p, reasons };
  });
}

// ---------------------------------------------------------------- KPI

export interface AdminMetrics {
  generatedAt: string;
  today: string;
  totalMembers: number;
  todayActive: number;
  active7: number;
  active30: number;
  activeRate7: number | null;
  newMembers7: number;
  revenueTotal: number;
  revenue7Total: number;
  revenue7d: { date: string; amount: number }[];
  dau7d: { date: string; count: number }[];
  cashOrders: number;
  pointsOrders: number;
  pointsRedeemed: number;
  vipActive: number;
  levelDistribution: { code: LevelCode; name: string; count: number; color: string }[];
  segments: { segment: Segment; label: string; count: number; definition: string }[];
  nft: { entitlements: number; mockIssued: number; eligible: number; pending: number; confirmed: number; failed: number };
  topProducts: { productId: number; title: string; priceType: string; count: number }[];
  recentOrders: (ReturnType<typeof publicOrder> & { userId: number; memberName: string; memberEmail: string })[];
  retention: { cohortSize: number; returned: number; rate: number | null; note: string };
}

export function getAdminMetrics(now: Date = new Date()): AdminMetrics {
  const db = getDb();
  const iso = now.toISOString();
  const today = taipeiDate(now);
  const dates7 = lastNDates(today, 7);
  const players = loadPlayerStats(now, db);
  const totalMembers = players.length;

  const activeSince = (fromDate: string) =>
    db
      .prepare(
        `SELECT COUNT(DISTINCT d.user_id) FROM daily_activity d JOIN users u ON u.id = d.user_id
         WHERE u.role = 'PLAYER' AND d.local_date >= ? AND d.local_date <= ?`,
      )
      .pluck()
      .get(fromDate, today) as number;
  const todayActive = activeSince(today);
  const active7 = activeSince(addDays(today, -6));
  const active30 = activeSince(addDays(today, -29));

  const dauRows = db
    .prepare(
      `SELECT d.local_date AS date, COUNT(DISTINCT d.user_id) AS count FROM daily_activity d JOIN users u ON u.id = d.user_id
       WHERE u.role = 'PLAYER' AND d.local_date >= ? AND d.local_date <= ? GROUP BY d.local_date`,
    )
    .all(dates7[0], today) as { date: string; count: number }[];
  const dauMap = new Map(dauRows.map((r) => [r.date, r.count]));

  // 模擬營收：已完成的 NT$ 商品與 VIP 訂單實付金額（積分訂單排除）；台北日期分組並補零
  const revRows = db
    .prepare(
      `SELECT date(created_at, '+8 hours') AS date, SUM(paid_amount) AS amount FROM orders
       WHERE status = 'COMPLETED' AND price_type = 'TWD' AND created_at <= ? GROUP BY date(created_at, '+8 hours')`,
    )
    .all(iso) as { date: string; amount: number }[];
  const revMap = new Map(revRows.map((r) => [r.date, r.amount]));
  const revenueTotal = revRows.reduce((s, r) => s + r.amount, 0);
  const revenue7d = dates7.map((date) => ({ date, amount: revMap.get(date) ?? 0 }));

  const orderAgg = db
    .prepare(
      `SELECT
         SUM(CASE WHEN price_type = 'TWD' THEN 1 ELSE 0 END) AS cash,
         SUM(CASE WHEN price_type = 'POINTS' THEN 1 ELSE 0 END) AS points,
         COALESCE(SUM(CASE WHEN price_type = 'POINTS' THEN paid_amount ELSE 0 END), 0) AS redeemed
       FROM orders WHERE status = 'COMPLETED' AND created_at <= ?`,
    )
    .get(iso) as { cash: number | null; points: number | null; redeemed: number };

  const levelRows = db
    .prepare(`SELECT ${LEVEL_SQL_CASE} AS code, COUNT(*) AS n FROM users WHERE role = 'PLAYER' AND created_at <= ? GROUP BY code`)
    .all(iso) as { code: LevelCode; n: number }[];
  const levelMap = new Map(levelRows.map((r) => [r.code, r.n]));

  const assetRows = db.prepare("SELECT status, COUNT(*) AS n FROM assets GROUP BY status").all() as { status: string; n: number }[];
  const assetMap = new Map(assetRows.map((r) => [r.status, r.n]));

  const topProducts = db
    .prepare(
      `SELECT o.product_id AS productId, p.title AS title, p.price_type AS priceType, COUNT(*) AS count
       FROM orders o JOIN products p ON p.id = o.product_id
       WHERE o.kind = 'PRODUCT' AND o.status = 'COMPLETED' GROUP BY o.product_id ORDER BY count DESC, o.product_id LIMIT 6`,
    )
    .all() as AdminMetrics["topProducts"];

  const recentOrders = (
    db
      .prepare(
        `SELECT o.*, u.display_name AS member_name, u.email AS member_email FROM orders o JOIN users u ON u.id = o.user_id
         ORDER BY o.created_at DESC, o.id DESC LIMIT 8`,
      )
      .all() as (OrderRow & { member_name: string; member_email: string })[]
  ).map((o) => ({ ...publicOrder(o), userId: o.user_id, memberName: o.member_name, memberEmail: o.member_email }));

  // 7 日回訪率（選做）：註冊日 D0，D1–D7 任一天有登入；只計已滿 7 日觀察期（D7 已結束）的玩家
  let cohortSize = 0;
  let returned = 0;
  for (const p of players) {
    const d0 = taipeiDate(new Date(p.createdAt));
    if (addDays(d0, 7) >= today) continue;
    cohortSize += 1;
    const hit = db
      .prepare("SELECT 1 FROM daily_activity WHERE user_id = ? AND local_date >= ? AND local_date <= ? LIMIT 1")
      .get(p.id, addDays(d0, 1), addDays(d0, 7));
    if (hit) returned += 1;
  }

  return {
    generatedAt: iso,
    today,
    totalMembers,
    todayActive,
    active7,
    active30,
    activeRate7: totalMembers > 0 ? active7 / totalMembers : null,
    newMembers7: players.filter((p) => p.segments.includes("NEW")).length,
    revenueTotal,
    revenue7Total: revenue7d.reduce((s, r) => s + r.amount, 0),
    revenue7d,
    dau7d: dates7.map((date) => ({ date, count: dauMap.get(date) ?? 0 })),
    cashOrders: orderAgg.cash ?? 0,
    pointsOrders: orderAgg.points ?? 0,
    pointsRedeemed: orderAgg.redeemed,
    vipActive: players.filter((p) => p.isVip).length,
    levelDistribution: LEVELS.map((l) => ({ code: l.code, name: l.name, count: levelMap.get(l.code) ?? 0, color: l.color })),
    segments: SEGMENTS.map((s) => ({
      segment: s,
      label: SEGMENT_LABEL[s],
      count: players.filter((p) => p.segments.includes(s)).length,
      definition: SEGMENT_DEFINITION[s],
    })),
    nft: {
      entitlements: assetRows.reduce((s, r) => s + r.n, 0),
      mockIssued: assetMap.get("MOCK_ISSUED") ?? 0,
      eligible: assetMap.get("ELIGIBLE") ?? 0,
      pending: assetMap.get("PENDING") ?? 0,
      confirmed: assetMap.get("CONFIRMED") ?? 0,
      failed: assetMap.get("FAILED") ?? 0,
    },
    topProducts,
    recentOrders,
    retention: {
      cohortSize,
      returned,
      rate: cohortSize > 0 ? returned / cohortSize : null,
      note:
        cohortSize < 30
          ? `樣本數小（n=${cohortSize}），且為虛構展示資料，僅示範計算方式，不代表實際成效。`
          : "展示資料計算結果，實際成效需正式上線後驗證。",
    },
  };
}

// ---------------------------------------------------------------- 會員管理

export type MemberSort = "created" | "lastLogin" | "xp" | "points" | "spend";

export function listMembers(
  params: { q?: string; segment?: Segment | "ALL"; level?: LevelCode | "ALL"; sort?: MemberSort; dir?: "asc" | "desc" },
  now: Date = new Date(),
): PlayerStats[] {
  const q = params.q?.trim().toLowerCase() ?? "";
  let rows = loadPlayerStats(now);
  if (q) rows = rows.filter((p) => p.email.includes(q) || p.displayName.toLowerCase().includes(q) || `gl-${String(p.id).padStart(6, "0")}`.includes(q));
  if (params.segment && params.segment !== "ALL") rows = rows.filter((p) => p.segments.includes(params.segment as Segment));
  if (params.level && params.level !== "ALL") rows = rows.filter((p) => p.level === params.level);
  const dir = params.dir === "asc" ? 1 : -1;
  const key = params.sort ?? "created";
  const val = (p: PlayerStats): number => {
    switch (key) {
      case "lastLogin":
        return p.lastLoginAt ? Date.parse(p.lastLoginAt) : 0;
      case "xp":
        return p.xp;
      case "points":
        return p.points;
      case "spend":
        return p.totalSpend;
      default:
        return Date.parse(p.createdAt);
    }
  };
  return rows.sort((a, b) => (val(a) - val(b)) * dir || a.id - b.id);
}

export function getMemberDetail(memberId: number, now: Date = new Date()) {
  const db = getDb();
  const stats = loadPlayerStats(now, db).find((p) => p.id === memberId);
  if (!stats) throw Errors.notFound("找不到此會員");
  const orders = (
    db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20").all(memberId) as OrderRow[]
  ).map(publicOrder);
  const ledger = db
    .prepare("SELECT * FROM points_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 20")
    .all(memberId) as { id: number; delta: number; balance_after: number; xp_delta: number; xp_after: number; reason: string; description: string; created_at: string }[];
  const assets = db
    .prepare("SELECT id, title, kind, rarity, status, mock_id, token_id, created_at FROM assets WHERE user_id = ? ORDER BY created_at DESC")
    .all(memberId) as { id: number; title: string; kind: string; rarity: string; status: string; mock_id: string | null; token_id: string | null; created_at: string }[];
  const tasks = db
    .prepare(
      `SELECT t.name AS name, tc.period_key AS periodKey, tc.claimed_at AS claimedAt FROM task_claims tc JOIN tasks t ON t.id = tc.task_id
       WHERE tc.user_id = ? ORDER BY tc.claimed_at DESC LIMIT 20`,
    )
    .all(memberId) as { name: string; periodKey: string; claimedAt: string }[];
  const campaigns = db
    .prepare(
      `SELECT c.title AS title, c.coupon_enabled AS couponEnabled, cr.delivered_at AS deliveredAt, cr.read_at AS readAt,
              cr.clicked_at AS clickedAt, cr.coupon_used_at AS couponUsedAt
       FROM campaign_recipients cr JOIN campaigns c ON c.id = cr.campaign_id WHERE cr.user_id = ? ORDER BY cr.delivered_at DESC LIMIT 10`,
    )
    .all(memberId) as { title: string; couponEnabled: number; deliveredAt: string; readAt: string | null; clickedAt: string | null; couponUsedAt: string | null }[];
  const activeDays30 = db
    .prepare("SELECT COUNT(*) FROM daily_activity WHERE user_id = ? AND local_date >= ?")
    .pluck()
    .get(memberId, addDays(taipeiDate(now), -29)) as number;
  const tags = [
    stats.levelName,
    ...(stats.isVip ? ["VIP"] : []),
    ...stats.segments.filter((s) => s !== "VIP").map((s) => SEGMENT_LABEL[s]),
    ...(stats.derivedPreference ? [`偏好：${CATEGORY_LABEL[stats.derivedPreference]}`] : []),
  ];
  return { stats, orders, ledger, assets, tasks, campaigns, activeDays30, tags };
}
