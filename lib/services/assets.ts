import { randomBytes } from "node:crypto";
import { getNftMode } from "@/lib/config";
import { getDb, writeTx, type DB } from "@/lib/db";
import type { AssetKind, AssetStatus, Category, Rarity } from "@/lib/domain/catalog";
import { Errors } from "@/lib/errors";
import { audit } from "./users";

export interface AssetRow {
  id: number;
  user_id: number;
  asset_key: string;
  kind: AssetKind;
  title: string;
  rarity: Rarity;
  category: Category | null;
  image_path: string;
  product_id: number | null;
  source_type: "REGISTRATION" | "TASK" | "ORDER";
  source_order_id: number | null;
  mock_id: string | null;
  claim_id: string | null;
  status: AssetStatus;
  chain_id: number | null;
  contract_address: string | null;
  token_id: string | null;
  tx_hash: string | null;
  mint_wallet: string | null;
  metadata_uri: string | null;
  last_error: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface AssetTemplate {
  assetKey: string;
  kind: AssetKind;
  title: string;
  rarity: Rarity;
  category: Category | null;
  imagePath: string;
}

export const MEMBERSHIP_CARD: AssetTemplate = {
  assetKey: "MEMBERSHIP_CARD",
  kind: "MEMBERSHIP",
  title: "GameLink 數位會員卡",
  rarity: "COMMON",
  category: null,
  imagePath: "/brand/membership-card.svg",
};

export const ADVENTURER_BADGE: AssetTemplate = {
  assetKey: "BADGE:ADVENTURER",
  kind: "BADGE",
  title: "冒險者徽章",
  rarity: "RARE",
  category: "BADGE",
  imagePath: "/items/adventurer-badge.svg",
};

export function productAssetKey(sku: string): string {
  return `PRODUCT:${sku}`;
}

/** 對鏈上合約完全不透明的 claimId（隨機 32 bytes，不含 email／姓名等個資），重試時固定不變。 */
export function newClaimId(): string {
  return `0x${randomBytes(32).toString("hex")}`;
}

const MOCK_PREFIX: Record<AssetKind, string> = { MEMBERSHIP: "MEM", BADGE: "BDG", ITEM: "ITM" };

/**
 * 發放資產資格（必須在呼叫端的 DB transaction 內執行）。
 * - mock 模式：狀態 MOCK_ISSUED，產生 MOCK 編號（不是 tokenId）。
 * - chain 模式：狀態 ELIGIBLE，產生 claimId，等待玩家按「鑄造 NFT」。
 * 同一資產一人一次：UNIQUE(user_id, asset_key)。
 */
export function issueAsset(
  db: DB,
  input: {
    userId: number;
    template: AssetTemplate;
    sourceType: AssetRow["source_type"];
    productId?: number | null;
    sourceOrderId?: number | null;
    now: Date;
  },
): AssetRow {
  const exists = db
    .prepare("SELECT 1 FROM assets WHERE user_id = ? AND asset_key = ?")
    .get(input.userId, input.template.assetKey);
  if (exists) {
    throw Errors.conflict("ALREADY_OWNED", "已持有此收藏，同一資產每人限取得一次");
  }
  const mode = getNftMode();
  const status: AssetStatus = mode === "chain" ? "ELIGIBLE" : "MOCK_ISSUED";
  const result = db
    .prepare(
      `INSERT INTO assets (user_id, asset_key, kind, title, rarity, category, image_path, product_id, source_type,
         source_order_id, claim_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.userId,
      input.template.assetKey,
      input.template.kind,
      input.template.title,
      input.template.rarity,
      input.template.category,
      input.template.imagePath,
      input.productId ?? null,
      input.sourceType,
      input.sourceOrderId ?? null,
      mode === "chain" ? newClaimId() : null,
      status,
      input.now.toISOString(),
    );
  const id = Number(result.lastInsertRowid);
  if (mode === "mock") {
    db.prepare("UPDATE assets SET mock_id = ? WHERE id = ?").run(
      `MOCK-${MOCK_PREFIX[input.template.kind]}-${String(id).padStart(6, "0")}`,
      id,
    );
  }
  return db.prepare("SELECT * FROM assets WHERE id = ?").get(id) as AssetRow;
}

export function listAssets(db: DB, userId: number): AssetRow[] {
  return db
    .prepare(
      "SELECT * FROM assets WHERE user_id = ? ORDER BY CASE kind WHEN 'MEMBERSHIP' THEN 0 WHEN 'BADGE' THEN 1 ELSE 2 END, created_at DESC, id DESC",
    )
    .all(userId) as AssetRow[];
}

export function getAsset(db: DB, assetId: number): AssetRow | undefined {
  return db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId) as AssetRow | undefined;
}

export function getMembershipAsset(db: DB, userId: number): AssetRow | undefined {
  return db
    .prepare("SELECT * FROM assets WHERE user_id = ? AND asset_key = ?")
    .get(userId, MEMBERSHIP_CARD.assetKey) as AssetRow | undefined;
}

/** metadata 檔名（不含個資）：membership-card、badge-adventurer、item-<sku> */
export function metadataSlug(asset: Pick<AssetRow, "asset_key">): string {
  if (asset.asset_key === MEMBERSHIP_CARD.assetKey) return "membership-card";
  if (asset.asset_key.startsWith("BADGE:")) return `badge-${asset.asset_key.slice(6).toLowerCase()}`;
  if (asset.asset_key.startsWith("PRODUCT:")) return `item-${asset.asset_key.slice(8).toLowerCase()}`;
  return asset.asset_key.toLowerCase().replace(/[^a-z0-9-]/g, "-");
}

/** 對外顯示用的資產資料（不含 claimId 以外的內部欄位） */
export function publicAsset(a: AssetRow) {
  return {
    id: a.id,
    assetKey: a.asset_key,
    kind: a.kind,
    title: a.title,
    rarity: a.rarity,
    category: a.category,
    imagePath: a.image_path,
    sourceType: a.source_type,
    sourceOrderId: a.source_order_id,
    productId: a.product_id,
    status: a.status,
    mockId: a.mock_id,
    chainId: a.chain_id,
    contractAddress: a.contract_address,
    tokenId: a.token_id,
    txHash: a.tx_hash,
    mintWallet: a.mint_wallet,
    metadataUri: a.metadata_uri,
    lastError: a.last_error,
    createdAt: a.created_at,
    confirmedAt: a.confirmed_at,
  };
}
export type PublicAsset = ReturnType<typeof publicAsset>;

/** mock → chain：把模擬收藏明確遷移為 ELIGIBLE（產生 claimId；保留 MOCK 編號作為歷史，不當作 tokenId）。 */
export function migrateMockAssetsToEligible(actorId: number | null, now: Date = new Date()): { migrated: number } {
  if (getNftMode() !== "chain") {
    throw Errors.rule(409, "NFT_MOCK_MODE", "請先在 .env.local 設定 NFT_MODE=chain 再遷移模擬收藏。");
  }
  const db = getDb();
  return writeTx(db, () => {
    const ids = db.prepare("SELECT id FROM assets WHERE status = 'MOCK_ISSUED' ORDER BY id").pluck().all() as number[];
    const update = db.prepare("UPDATE assets SET status = 'ELIGIBLE', claim_id = COALESCE(claim_id, ?), last_error = NULL WHERE id = ? AND status = 'MOCK_ISSUED'");
    for (const id of ids) update.run(newClaimId(), id);
    audit(db, { actorId, action: "NFT_MOCK_MIGRATED", targetType: "assets", metadata: { count: ids.length }, now });
    return { migrated: ids.length };
  });
}
