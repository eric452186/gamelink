import { getAppOrigin, getChainConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { RARITY_LABEL } from "@/lib/domain/catalog";
import { ADVENTURER_BADGE, MEMBERSHIP_CARD, metadataSlug, type AssetRow } from "./assets";

/**
 * NFT metadata（ERC-721 metadata JSON）與 tokenURI。這個模組不連線區塊鏈，
 * 公開的 metadata API 與匯出腳本都只依賴這裡。
 */

/**
 * tokenURI = NFT_METADATA_BASE_URL/<slug>.json（同一種收藏共用一份 metadata，不含任何會員資料）。
 * 加上 .json 讓同一個 tokenURI 既能指向本站 API，也能指向 nft:export-metadata 匯出的靜態檔。
 */
export function tokenUriFor(asset: Pick<AssetRow, "asset_key">): string {
  return `${getChainConfig().metadataBaseUrl}/${metadataSlug(asset)}.json`;
}

export interface NftMetadata {
  name: string;
  description: string;
  image: string;
  external_url: string;
  attributes: { trait_type: string; value: string }[];
}

const KIND_TRAIT = { MEMBERSHIP: "Membership Card", BADGE: "Achievement Badge", ITEM: "Collectible" } as const;

/**
 * 公開 metadata（ERC-721 metadata JSON）。只含收藏本身的資訊：
 * 不含 email、登入、消費、積分或會員等級等 CRM 個資。
 */
export function nftMetadata(slug: string, imageBase: string = getAppOrigin()): NftMetadata | null {
  const base = imageBase.replace(/\/+$/, "");
  const make = (input: { title: string; description: string; image: string; kind: keyof typeof KIND_TRAIT; rarity: keyof typeof RARITY_LABEL }) => ({
    name: input.title,
    description: input.description,
    image: `${base}${input.image}`,
    external_url: base,
    attributes: [
      { trait_type: "Asset Type", value: KIND_TRAIT[input.kind] },
      { trait_type: "Rarity", value: input.rarity.charAt(0) + input.rarity.slice(1).toLowerCase() },
      { trait_type: "Transferable", value: "No (ERC-5192 locked)" },
      { trait_type: "Brand", value: "GameLink (fictional)" },
    ],
  });
  if (slug === "membership-card") {
    return make({
      title: MEMBERSHIP_CARD.title,
      description: "GameLink 數位會員卡：證明 GameLink 會員資格的不可轉讓 NFT。會員等級與權益以 GameLink CRM 為準，不寫入鏈上。",
      image: MEMBERSHIP_CARD.imagePath,
      kind: "MEMBERSHIP",
      rarity: MEMBERSHIP_CARD.rarity,
    });
  }
  if (slug === "badge-adventurer") {
    return make({
      title: ADVENTURER_BADGE.title,
      description: "完成「進階挑戰：開啟星門」的成就徽章（GameLink 期末專題原型）。",
      image: ADVENTURER_BADGE.imagePath,
      kind: "BADGE",
      rarity: ADVENTURER_BADGE.rarity,
    });
  }
  const m = /^item-([a-z0-9-]{3,60})$/.exec(slug);
  if (!m) return null;
  const product = getDb()
    .prepare("SELECT title, description, rarity, image_path FROM products WHERE lower(sku) = ?")
    .get(m[1]) as { title: string; description: string; rarity: keyof typeof RARITY_LABEL; image_path: string } | undefined;
  if (!product) return null;
  return make({ title: product.title, description: product.description, image: product.image_path, kind: "ITEM", rarity: product.rarity });
}

/** 所有可能被鑄造的 metadata slug（匯出腳本使用） */
export function allMetadataSlugs(): string[] {
  const skus = getDb().prepare("SELECT sku FROM products ORDER BY id").pluck().all() as string[];
  return ["membership-card", "badge-adventurer", ...skus.map((s) => `item-${s.toLowerCase()}`)];
}
