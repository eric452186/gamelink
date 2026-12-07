import { getDb, writeTx, type DB } from "@/lib/db";
import {
  VIP_PLAN,
  cashRewardPoints,
  discountedPrice,
  type Category,
  type PriceType,
  type Rarity,
} from "@/lib/domain/catalog";
import { levelByCode, levelFromXp, meetsLevel, type LevelCode } from "@/lib/domain/levels";
import { Errors } from "@/lib/errors";
import { DAY_MS } from "@/lib/time";
import { issueAsset, productAssetKey, publicAsset, type PublicAsset } from "./assets";
import { applyLedger } from "./ledger";
import { isVipActive, requireUserRow, type UserRow } from "./users";

export interface ProductRow {
  id: number;
  sku: string;
  title: string;
  description: string;
  category: Category;
  rarity: Rarity;
  image_path: string;
  price_type: PriceType;
  price_amount: number;
  stock_remaining: number;
  initial_supply: number;
  min_level: LevelCode;
  vip_only: number;
  active: number;
  created_at: string;
  updated_at: string;
}

export interface OrderRow {
  id: number;
  user_id: number;
  product_id: number | null;
  kind: "PRODUCT" | "VIP";
  item_title: string;
  item_sku: string | null;
  item_category: Category | null;
  price_type: PriceType;
  list_amount: number;
  discount_amount: number;
  paid_amount: number;
  discount_type: "VIP" | "COUPON" | null;
  points_awarded: number;
  xp_awarded: number;
  status: "COMPLETED" | "CANCELLED" | "REFUNDED";
  is_simulated: number;
  idempotency_key: string;
  coupon_id: number | null;
  vip_expires_after: string | null;
  created_at: string;
}

export type LockReason = "OWNED" | "LEVEL" | "VIP_ONLY" | "SOLD_OUT" | "INSUFFICIENT_POINTS" | null;

export interface ShopProduct {
  id: number;
  sku: string;
  title: string;
  description: string;
  category: Category;
  rarity: Rarity;
  imagePath: string;
  priceType: PriceType;
  priceAmount: number;
  /** NT$ 商品若為 VIP，顯示 9 折後價格；積分商品等於原價 */
  vipPrice: number | null;
  stockRemaining: number;
  initialSupply: number;
  minLevel: LevelCode;
  minLevelName: string;
  vipOnly: boolean;
  owned: boolean;
  canPurchase: boolean;
  lockReason: LockReason;
  lockMessage: string | null;
  popularity: number;
}

export function publicOrder(o: OrderRow) {
  return {
    id: o.id,
    kind: o.kind,
    productId: o.product_id,
    itemTitle: o.item_title,
    itemSku: o.item_sku,
    priceType: o.price_type,
    listAmount: o.list_amount,
    discountAmount: o.discount_amount,
    paidAmount: o.paid_amount,
    discountType: o.discount_type,
    pointsAwarded: o.points_awarded,
    xpAwarded: o.xp_awarded,
    status: o.status,
    isSimulated: o.is_simulated === 1,
    couponId: o.coupon_id,
    vipExpiresAfter: o.vip_expires_after,
    createdAt: o.created_at,
  };
}
export type PublicOrder = ReturnType<typeof publicOrder>;

function popularityMap(db: DB): Map<number, number> {
  const rows = db
    .prepare(
      "SELECT product_id AS id, COUNT(*) AS n FROM orders WHERE kind = 'PRODUCT' AND status = 'COMPLETED' GROUP BY product_id",
    )
    .all() as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}

function ownedProductIds(db: DB, userId: number): Set<number> {
  const ids = db
    .prepare("SELECT product_id FROM assets WHERE user_id = ? AND product_id IS NOT NULL")
    .pluck()
    .all(userId) as number[];
  return new Set(ids);
}

export function evaluateProduct(
  p: ProductRow,
  user: Pick<UserRow, "xp" | "points" | "vip_expires_at">,
  owned: boolean,
  popularity: number,
  now: Date,
): ShopProduct {
  const vip = isVipActive(user.vip_expires_at, now);
  const level = levelByCode(p.min_level);
  let lockReason: LockReason = null;
  let lockMessage: string | null = null;
  if (owned) {
    lockReason = "OWNED";
    lockMessage = "已持有（每位會員每款限取得一次）";
  } else if (!meetsLevel(user.xp, p.min_level)) {
    lockReason = "LEVEL";
    lockMessage = `需要${level.name}以上（目前 ${levelFromXp(user.xp).name}）`;
  } else if (p.vip_only === 1 && !vip) {
    lockReason = "VIP_ONLY";
    lockMessage = "VIP 會員限定商品";
  } else if (p.stock_remaining <= 0) {
    lockReason = "SOLD_OUT";
    lockMessage = "已售罄";
  } else if (p.price_type === "POINTS" && user.points < p.price_amount) {
    lockReason = "INSUFFICIENT_POINTS";
    lockMessage = `積分不足，還差 ${p.price_amount - user.points} 積分`;
  }
  return {
    id: p.id,
    sku: p.sku,
    title: p.title,
    description: p.description,
    category: p.category,
    rarity: p.rarity,
    imagePath: p.image_path,
    priceType: p.price_type,
    priceAmount: p.price_amount,
    vipPrice: p.price_type === "TWD" && vip ? discountedPrice(p.price_amount) : null,
    stockRemaining: p.stock_remaining,
    initialSupply: p.initial_supply,
    minLevel: p.min_level,
    minLevelName: level.name,
    vipOnly: p.vip_only === 1,
    owned,
    canPurchase: lockReason === null,
    lockReason,
    lockMessage,
    popularity,
  };
}

/** 商城列表（只列上架商品），含每位玩家的可購買狀態與原因 */
export function listShopProducts(userId: number, now: Date = new Date()): ShopProduct[] {
  const db = getDb();
  const user = requireUserRow(db, userId);
  const owned = ownedProductIds(db, userId);
  const pop = popularityMap(db);
  const rows = db.prepare("SELECT * FROM products WHERE active = 1 ORDER BY price_type DESC, price_amount, id").all() as ProductRow[];
  return rows.map((p) => evaluateProduct(p, user, owned.has(p.id), pop.get(p.id) ?? 0, now));
}

export function getShopProductBySku(userId: number, sku: string, now: Date = new Date()): ShopProduct | null {
  const db = getDb();
  const p = db.prepare("SELECT * FROM products WHERE sku = ? AND active = 1").get(sku) as ProductRow | undefined;
  if (!p) return null;
  const user = requireUserRow(db, userId);
  return evaluateProduct(p, user, ownedProductIds(db, userId).has(p.id), popularityMap(db).get(p.id) ?? 0, now);
}

export interface CouponView {
  id: number;
  campaignId: number;
  title: string;
  expiresAt: string;
}

/** 玩家可用的一次性九折券（屬於本人、活動已送出、未過期、未使用） */
export function listAvailableCoupons(userId: number, now: Date = new Date()): CouponView[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT cr.id AS id, c.id AS campaignId, c.title AS title, c.expires_at AS expiresAt
       FROM campaign_recipients cr JOIN campaigns c ON c.id = cr.campaign_id
       WHERE cr.user_id = ? AND c.coupon_enabled = 1 AND c.status = 'SENT'
         AND cr.coupon_used_at IS NULL AND c.expires_at > ?
       ORDER BY c.expires_at, cr.id`,
    )
    .all(userId, now.toISOString()) as CouponView[];
}

export type OrderInput =
  | { kind: "PRODUCT"; productId: number; idempotencyKey: string; couponId?: number | null }
  | { kind: "VIP"; idempotencyKey: string };

export interface PurchaseResult {
  order: PublicOrder;
  replayed: boolean;
  asset: PublicAsset | null;
  pointsAfter: number;
  xpAfter: number;
  vipExpiresAt: string | null;
  leveledUp: boolean;
  levelAfter: string;
}

function resultFor(db: DB, order: OrderRow, replayed: boolean, levelBeforeXp: number): PurchaseResult {
  const user = requireUserRow(db, order.user_id);
  const asset = order.kind === "PRODUCT"
    ? (db.prepare("SELECT * FROM assets WHERE source_order_id = ?").get(order.id) as Parameters<typeof publicAsset>[0] | undefined)
    : undefined;
  const after = levelFromXp(user.xp);
  return {
    order: publicOrder(order),
    replayed,
    asset: asset ? publicAsset(asset) : null,
    pointsAfter: user.points,
    xpAfter: user.xp,
    vipExpiresAt: user.vip_expires_at,
    leveledUp: after.minXp > levelFromXp(levelBeforeXp).minXp,
    levelAfter: after.name,
  };
}

/**
 * 下單（積分兌換、NT$ 模擬購買、VIP 方案）。
 * 價格、折扣、庫存、等級、VIP、積分一律由伺服器讀取；整個流程在單一 BEGIN IMMEDIATE 交易內，
 * 任何一步失敗都會回滾（不扣庫存、不扣積分、不建訂單）。idempotencyKey 重送只回傳原訂單。
 */
export function placeOrder(userId: number, input: OrderInput, now: Date = new Date()): PurchaseResult {
  const db = getDb();
  return writeTx(db, () => {
    const existing = db
      .prepare("SELECT * FROM orders WHERE user_id = ? AND idempotency_key = ?")
      .get(userId, input.idempotencyKey) as OrderRow | undefined;
    if (existing) {
      const same = existing.kind === input.kind && (input.kind === "VIP" || existing.product_id === input.productId);
      if (!same) throw Errors.conflict("IDEMPOTENCY_KEY_REUSED", "此交易識別碼已用於另一筆訂單");
      return resultFor(db, existing, true, requireUserRow(db, userId).xp);
    }

    const user = requireUserRow(db, userId);
    if (user.role !== "PLAYER") throw Errors.forbidden("此功能僅限玩家帳號使用");
    const xpBefore = user.xp;
    const iso = now.toISOString();

    if (input.kind === "VIP") {
      const base = Math.max(now.getTime(), user.vip_expires_at ? Date.parse(user.vip_expires_at) : 0);
      const newExpiry = new Date(base + VIP_PLAN.days * DAY_MS).toISOString();
      const res = db
        .prepare(
          `INSERT INTO orders (user_id, product_id, kind, item_title, item_sku, item_category, price_type, list_amount,
             discount_amount, paid_amount, discount_type, status, idempotency_key, vip_expires_after, created_at)
           VALUES (?, NULL, 'VIP', ?, 'VIP-30D', NULL, 'TWD', ?, 0, ?, NULL, 'COMPLETED', ?, ?, ?)`,
        )
        .run(userId, VIP_PLAN.title, VIP_PLAN.priceTwd, VIP_PLAN.priceTwd, input.idempotencyKey, newExpiry, iso);
      db.prepare("UPDATE users SET vip_expires_at = ? WHERE id = ?").run(newExpiry, userId);
      const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(Number(res.lastInsertRowid)) as OrderRow;
      return resultFor(db, order, false, xpBefore);
    }

    const product = db.prepare("SELECT * FROM products WHERE id = ?").get(input.productId) as ProductRow | undefined;
    if (!product) throw Errors.notFound("找不到此商品");
    if (product.active !== 1) throw Errors.conflict("PRODUCT_INACTIVE", "此商品已下架");
    if (!meetsLevel(user.xp, product.min_level)) {
      throw Errors.rule(403, "LEVEL_REQUIRED", `等級不足：此商品需要${levelByCode(product.min_level).name}以上`);
    }
    const vip = isVipActive(user.vip_expires_at, now);
    if (product.vip_only === 1 && !vip) throw Errors.rule(403, "VIP_REQUIRED", "此商品限 VIP 會員購買");
    const owned =
      db.prepare("SELECT 1 FROM assets WHERE user_id = ? AND asset_key = ?").get(userId, productAssetKey(product.sku)) ||
      db
        .prepare("SELECT 1 FROM orders WHERE user_id = ? AND product_id = ? AND status = 'COMPLETED'")
        .get(userId, product.id);
    if (owned) throw Errors.conflict("ALREADY_OWNED", "你已持有此商品（每位會員每款限取得一次）");
    if (product.stock_remaining <= 0) throw Errors.conflict("SOLD_OUT", "此商品已售罄");

    const list = product.price_amount;
    let discount = 0;
    let discountType: "VIP" | "COUPON" | null = null;
    let couponId: number | null = null;

    if (product.price_type === "POINTS") {
      if (input.couponId) throw Errors.rule(400, "COUPON_NOT_APPLICABLE", "優惠券只適用於 NT$ 商品");
      if (user.points < list) {
        throw Errors.conflict("INSUFFICIENT_POINTS", `積分不足：需要 ${list}，目前只有 ${user.points}`);
      }
    } else if (input.couponId) {
      if (vip) {
        throw Errors.rule(400, "COUPON_NOT_STACKABLE", "VIP 已享 9 折，優惠券不可疊加（券會保留給你）");
      }
      const coupon = db
        .prepare(
          `SELECT cr.id, cr.user_id, cr.coupon_used_at, c.coupon_enabled, c.status, c.expires_at
           FROM campaign_recipients cr JOIN campaigns c ON c.id = cr.campaign_id WHERE cr.id = ?`,
        )
        .get(input.couponId) as
        | { id: number; user_id: number; coupon_used_at: string | null; coupon_enabled: number; status: string; expires_at: string }
        | undefined;
      if (!coupon || coupon.user_id !== userId || coupon.coupon_enabled !== 1 || coupon.status !== "SENT") {
        throw Errors.rule(400, "COUPON_INVALID", "找不到可用的優惠券");
      }
      if (coupon.coupon_used_at) throw Errors.conflict("COUPON_USED", "此優惠券已使用過");
      if (Date.parse(coupon.expires_at) <= now.getTime()) throw Errors.rule(400, "COUPON_EXPIRED", "此優惠券已過期");
      discount = list - discountedPrice(list);
      discountType = "COUPON";
      couponId = coupon.id;
    } else if (vip) {
      discount = list - discountedPrice(list);
      discountType = "VIP";
    }
    const paid = list - discount;

    const stock = db
      .prepare("UPDATE products SET stock_remaining = stock_remaining - 1, updated_at = ? WHERE id = ? AND stock_remaining > 0")
      .run(iso, product.id);
    if (stock.changes !== 1) throw Errors.conflict("SOLD_OUT", "此商品已售罄");

    const res = db
      .prepare(
        `INSERT INTO orders (user_id, product_id, kind, item_title, item_sku, item_category, price_type, list_amount,
           discount_amount, paid_amount, discount_type, status, idempotency_key, coupon_id, created_at)
         VALUES (?, ?, 'PRODUCT', ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?)`,
      )
      .run(
        userId,
        product.id,
        product.title,
        product.sku,
        product.category,
        product.price_type,
        list,
        discount,
        paid,
        discountType,
        input.idempotencyKey,
        couponId,
        iso,
      );
    const orderId = Number(res.lastInsertRowid);

    if (product.price_type === "POINTS") {
      applyLedger(db, {
        userId,
        delta: -list,
        xpDelta: 0,
        reason: "POINTS_REDEMPTION",
        sourceType: "ORDER",
        sourceId: orderId,
        description: `兌換「${product.title}」`,
        now,
      });
    } else {
      const reward = cashRewardPoints(paid);
      if (reward > 0) {
        applyLedger(db, {
          userId,
          delta: reward,
          xpDelta: reward,
          reason: "PURCHASE_REWARD",
          sourceType: "ORDER",
          sourceId: orderId,
          description: `購買「${product.title}」消費回饋（實付 NT$${paid}）`,
          now,
        });
        db.prepare("UPDATE orders SET points_awarded = ?, xp_awarded = ? WHERE id = ?").run(reward, reward, orderId);
      }
    }

    if (couponId) {
      const used = db
        .prepare("UPDATE campaign_recipients SET coupon_used_at = ?, order_id = ? WHERE id = ? AND coupon_used_at IS NULL")
        .run(iso, orderId, couponId);
      if (used.changes !== 1) throw Errors.conflict("COUPON_USED", "此優惠券已使用過");
    }

    issueAsset(db, {
      userId,
      template: {
        assetKey: productAssetKey(product.sku),
        kind: "ITEM",
        title: product.title,
        rarity: product.rarity,
        category: product.category,
        imagePath: product.image_path,
      },
      sourceType: "ORDER",
      productId: product.id,
      sourceOrderId: orderId,
      now,
    });

    const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow;
    return resultFor(db, order, false, xpBefore);
  });
}

export function listOrdersForUser(userId: number, limit = 50): PublicOrder[] {
  const db = getDb();
  return (
    db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?").all(userId, limit) as OrderRow[]
  ).map(publicOrder);
}
