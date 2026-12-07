import { getDb, writeTx } from "@/lib/db";
import type { AssetStatus, Category, PriceType, Rarity } from "@/lib/domain/catalog";
import type { LevelCode } from "@/lib/domain/levels";
import { Errors } from "@/lib/errors";
import { publicAsset, type AssetRow } from "./assets";
import { publicOrder, type OrderRow, type ProductRow } from "./shop";
import { audit } from "./users";

// ---------------------------------------------------------------- 商品管理

export interface AdminProduct {
  id: number;
  sku: string;
  title: string;
  description: string;
  category: Category;
  rarity: Rarity;
  imagePath: string;
  priceType: PriceType;
  priceAmount: number;
  stockRemaining: number;
  initialSupply: number;
  sold: number;
  revenue: number;
  minLevel: LevelCode;
  vipOnly: boolean;
  active: boolean;
  hasOrders: boolean;
  updatedAt: string;
}

export function listAdminProducts(): AdminProduct[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*,
         (SELECT COUNT(*) FROM orders o WHERE o.product_id = p.id AND o.status = 'COMPLETED') AS sold,
         (SELECT COALESCE(SUM(paid_amount), 0) FROM orders o WHERE o.product_id = p.id AND o.status = 'COMPLETED' AND o.price_type = 'TWD') AS revenue,
         (SELECT COUNT(*) FROM orders o WHERE o.product_id = p.id) AS order_refs
       FROM products p ORDER BY p.active DESC, p.price_type DESC, p.price_amount, p.id`,
    )
    .all() as (ProductRow & { sold: number; revenue: number; order_refs: number })[];
  return rows.map((p) => ({
    id: p.id,
    sku: p.sku,
    title: p.title,
    description: p.description,
    category: p.category,
    rarity: p.rarity,
    imagePath: p.image_path,
    priceType: p.price_type,
    priceAmount: p.price_amount,
    stockRemaining: p.stock_remaining,
    initialSupply: p.initial_supply,
    sold: p.sold,
    revenue: p.revenue,
    minLevel: p.min_level,
    vipOnly: p.vip_only === 1,
    active: p.active === 1,
    hasOrders: p.order_refs > 0,
    updatedAt: p.updated_at,
  }));
}

export function createProduct(
  adminId: number,
  input: {
    sku: string;
    title: string;
    description: string;
    category: Category;
    rarity: Rarity;
    imagePath: string;
    priceType: PriceType;
    priceAmount: number;
    stock: number;
    minLevel: LevelCode;
    vipOnly: boolean;
    active: boolean;
  },
  now: Date = new Date(),
): AdminProduct {
  const db = getDb();
  const id = writeTx(db, () => {
    if (db.prepare("SELECT 1 FROM products WHERE sku = ?").get(input.sku)) {
      throw Errors.conflict("SKU_TAKEN", "SKU 已存在");
    }
    const iso = now.toISOString();
    const res = db
      .prepare(
        `INSERT INTO products (sku, title, description, category, rarity, image_path, price_type, price_amount,
           stock_remaining, initial_supply, min_level, vip_only, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.sku,
        input.title,
        input.description,
        input.category,
        input.rarity,
        input.imagePath,
        input.priceType,
        input.priceAmount,
        input.stock,
        input.stock,
        input.minLevel,
        input.vipOnly ? 1 : 0,
        input.active ? 1 : 0,
        iso,
        iso,
      );
    const productId = Number(res.lastInsertRowid);
    audit(db, { actorId: adminId, action: "PRODUCT_CREATE", targetType: "product", targetId: productId, metadata: { sku: input.sku }, now });
    return productId;
  });
  return listAdminProducts().find((p) => p.id === id)!;
}

/**
 * 修改商品：價格只影響之後的訂單（既有訂單保留價格快照）；
 * 調整庫存時 initial_supply 會同步「已售出 + 新庫存」，維持供應量與資產資格一致。
 */
export function updateProduct(
  adminId: number,
  productId: number,
  input: {
    title?: string;
    description?: string;
    priceAmount?: number;
    stockRemaining?: number;
    minLevel?: LevelCode;
    vipOnly?: boolean;
    active?: boolean;
  },
  now: Date = new Date(),
): AdminProduct {
  const db = getDb();
  writeTx(db, () => {
    const p = db.prepare("SELECT * FROM products WHERE id = ?").get(productId) as ProductRow | undefined;
    if (!p) throw Errors.notFound("找不到此商品");
    const sold = p.initial_supply - p.stock_remaining;
    const stock = input.stockRemaining ?? p.stock_remaining;
    db.prepare(
      `UPDATE products SET title = ?, description = ?, price_amount = ?, stock_remaining = ?, initial_supply = ?,
         min_level = ?, vip_only = ?, active = ?, updated_at = ? WHERE id = ?`,
    ).run(
      input.title ?? p.title,
      input.description ?? p.description,
      input.priceAmount ?? p.price_amount,
      stock,
      sold + stock,
      input.minLevel ?? p.min_level,
      input.vipOnly === undefined ? p.vip_only : input.vipOnly ? 1 : 0,
      input.active === undefined ? p.active : input.active ? 1 : 0,
      now.toISOString(),
      productId,
    );
    audit(db, { actorId: adminId, action: "PRODUCT_UPDATE", targetType: "product", targetId: productId, metadata: { changes: input }, now });
  });
  return listAdminProducts().find((p) => p.id === productId)!;
}

/** 有歷史交易（訂單或已發放資產）的商品不可硬刪除，只能下架。 */
export function deleteProduct(adminId: number, productId: number, now: Date = new Date()): { deleted: true } {
  const db = getDb();
  return writeTx(db, () => {
    const p = db.prepare("SELECT id, sku FROM products WHERE id = ?").get(productId) as { id: number; sku: string } | undefined;
    if (!p) throw Errors.notFound("找不到此商品");
    const refs =
      (db.prepare("SELECT COUNT(*) FROM orders WHERE product_id = ?").pluck().get(productId) as number) +
      (db.prepare("SELECT COUNT(*) FROM assets WHERE product_id = ?").pluck().get(productId) as number);
    if (refs > 0) throw Errors.conflict("PRODUCT_HAS_ORDERS", "此商品已有交易紀錄，不可刪除；請改為「下架」");
    db.prepare("DELETE FROM products WHERE id = ?").run(productId);
    audit(db, { actorId: adminId, action: "PRODUCT_DELETE", targetType: "product", targetId: productId, metadata: { sku: p.sku }, now });
    return { deleted: true as const };
  });
}

// ---------------------------------------------------------------- 訂單

export function listAdminOrders(params: { q?: string; priceType?: PriceType | "ALL"; kind?: "PRODUCT" | "VIP" | "ALL" } = {}) {
  const db = getDb();
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (params.priceType && params.priceType !== "ALL") {
    where.push("o.price_type = ?");
    args.push(params.priceType);
  }
  if (params.kind && params.kind !== "ALL") {
    where.push("o.kind = ?");
    args.push(params.kind);
  }
  const q = params.q?.trim().toLowerCase();
  if (q) {
    where.push("(lower(u.email) LIKE ? OR lower(u.display_name) LIKE ? OR lower(o.item_title) LIKE ? OR CAST(o.id AS TEXT) = ?)");
    args.push(`%${q}%`, `%${q}%`, `%${q}%`, q.replace(/^#/, ""));
  }
  const rows = db
    .prepare(
      `SELECT o.*, u.display_name AS member_name, u.email AS member_email FROM orders o JOIN users u ON u.id = o.user_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY o.created_at DESC, o.id DESC LIMIT 300`,
    )
    .all(...args) as (OrderRow & { member_name: string; member_email: string })[];
  return rows.map((o) => ({ ...publicOrder(o), userId: o.user_id, memberName: o.member_name, memberEmail: o.member_email }));
}

// ---------------------------------------------------------------- NFT / 資產

export function listAdminAssets(params: { status?: AssetStatus | "ALL"; kind?: string } = {}) {
  const db = getDb();
  const where: string[] = [];
  const args: string[] = [];
  if (params.status && params.status !== "ALL") {
    where.push("a.status = ?");
    args.push(params.status);
  }
  if (params.kind && params.kind !== "ALL") {
    where.push("a.kind = ?");
    args.push(params.kind);
  }
  const rows = db
    .prepare(
      `SELECT a.*, u.display_name AS member_name, u.email AS member_email, u.wallet_address AS member_wallet,
         (SELECT COUNT(*) FROM mint_attempts m WHERE m.asset_id = a.id) AS attempts
       FROM assets a JOIN users u ON u.id = a.user_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY a.created_at DESC, a.id DESC LIMIT 300`,
    )
    .all(...args) as (AssetRow & { member_name: string; member_email: string; member_wallet: string | null; attempts: number })[];
  return rows.map((a) => ({
    ...publicAsset(a),
    userId: a.user_id,
    memberName: a.member_name,
    memberEmail: a.member_email,
    attempts: a.attempts,
    memberWallet: a.member_wallet,
  }));
}

export type AdminAsset = ReturnType<typeof listAdminAssets>[number];

/** 單一資產（含會員與錢包），供後台鏈上核對頁使用 */
export function getAdminAsset(assetId: number): AdminAsset | null {
  const a = getDb()
    .prepare(
      `SELECT a.*, u.display_name AS member_name, u.email AS member_email, u.wallet_address AS member_wallet,
         (SELECT COUNT(*) FROM mint_attempts m WHERE m.asset_id = a.id) AS attempts
       FROM assets a JOIN users u ON u.id = a.user_id WHERE a.id = ?`,
    )
    .get(assetId) as (AssetRow & { member_name: string; member_email: string; member_wallet: string | null; attempts: number }) | undefined;
  if (!a) return null;
  return { ...publicAsset(a), userId: a.user_id, memberName: a.member_name, memberEmail: a.member_email, attempts: a.attempts, memberWallet: a.member_wallet };
}

export function listMintAttempts(limit = 30, assetId?: number) {
  const db = getDb();
  const sql = `SELECT m.*, a.title AS asset_title FROM mint_attempts m JOIN assets a ON a.id = m.asset_id
     ${assetId === undefined ? "" : "WHERE m.asset_id = ?"} ORDER BY m.updated_at DESC, m.id DESC LIMIT ?`;
  const args = assetId === undefined ? [limit] : [assetId, limit];
  return db.prepare(sql).all(...args) as {
    id: number;
    asset_id: number;
    asset_title: string;
    chain_id: number;
    contract_address: string;
    tx_hash: string | null;
    status: string;
    error: string | null;
    created_at: string;
    updated_at: string;
  }[];
}

/** 各 NFT 狀態的資產數（不受列表筆數上限影響） */
export function assetStatusCounts(): Record<AssetStatus, number> {
  const rows = getDb().prepare("SELECT status, COUNT(*) AS n FROM assets GROUP BY status").all() as { status: AssetStatus; n: number }[];
  const out: Record<AssetStatus, number> = { MOCK_ISSUED: 0, ELIGIBLE: 0, PENDING: 0, CONFIRMED: 0, FAILED: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}
