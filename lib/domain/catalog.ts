/** 商品、資產與商業規則的共用常數與顯示文字（前後端共用，不含秘密）。 */

export type Category = "WEAPON_SKIN" | "CHARACTER_SKIN" | "BADGE";
export type Rarity = "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC";
export type PriceType = "POINTS" | "TWD";
export type AssetKind = "MEMBERSHIP" | "BADGE" | "ITEM";
export type AssetStatus = "MOCK_ISSUED" | "ELIGIBLE" | "PENDING" | "CONFIRMED" | "FAILED";
export type Segment = "ALL" | "NEW" | "ACTIVE" | "HIGH_VALUE" | "AT_RISK" | "VIP";

/** 同分時的固定排序 */
export const CATEGORY_ORDER: readonly Category[] = ["WEAPON_SKIN", "CHARACTER_SKIN", "BADGE"];

export const CATEGORY_LABEL: Record<Category, string> = {
  WEAPON_SKIN: "武器外觀",
  CHARACTER_SKIN: "角色造型",
  BADGE: "徽章",
};

export const RARITY_LABEL: Record<Rarity, string> = {
  COMMON: "普通",
  RARE: "稀有",
  EPIC: "史詩",
  LEGENDARY: "傳說",
  MYTHIC: "神話",
};

export const RARITY_COLOR: Record<Rarity, string> = {
  COMMON: "#A9B4CF",
  RARE: "#22D3EE",
  EPIC: "#A78BFA",
  LEGENDARY: "#F5C76A",
  MYTHIC: "#F0ABFC",
};

export const ASSET_KIND_LABEL: Record<AssetKind, string> = {
  MEMBERSHIP: "會員卡",
  BADGE: "成就徽章",
  ITEM: "商城收藏",
};

export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = {
  MOCK_ISSUED: "模擬 NFT／未上鏈",
  ELIGIBLE: "待鑄造（已具資格）",
  PENDING: "鑄造中（交易待確認）",
  CONFIRMED: "已上鏈確認",
  FAILED: "鑄造失敗（可重試）",
};

export const SEGMENT_LABEL: Record<Segment, string> = {
  ALL: "全部玩家",
  NEW: "新會員",
  ACTIVE: "活躍玩家",
  HIGH_VALUE: "高價值玩家",
  AT_RISK: "流失風險玩家",
  VIP: "VIP 會員",
};

export const SEGMENT_DEFINITION: Record<Segment, string> = {
  ALL: "所有玩家（不含管理員）。",
  NEW: "註冊未滿 7 天（以註冊時間距今計算）。",
  ACTIVE: "最近 7 個台北日期（含今天）內有登入紀錄。",
  HIGH_VALUE: "累計已完成的模擬現金訂單（含 VIP 方案）實付金額 ≥ NT$500。",
  AT_RISK: "最近登入距今 ≥ 14 天；從未登入者以註冊時間計算。規則式標記，非 AI 預測。",
  VIP: "VIP 到期時間晚於現在。VIP 與忠誠等級分開計算。",
};

/** 後台可選用的商品圖（皆為本專案原創 SVG，放在 public/items） */
export const PRODUCT_IMAGES = [
  "/items/legend-weapon.svg",
  "/items/starnight-knight.svg",
  "/items/golden-dragon-badge.svg",
  "/items/star-traveler.svg",
  "/items/phantom-blade.svg",
  "/items/diamond-genesis-badge.svg",
  "/items/adventurer-badge.svg",
] as const;
export type ProductImage = (typeof PRODUCT_IMAGES)[number];

export const PRODUCT_IMAGE_LABEL: Record<ProductImage, string> = {
  "/items/legend-weapon.svg": "傳說長劍",
  "/items/starnight-knight.svg": "星夜騎士頭盔",
  "/items/golden-dragon-badge.svg": "黃金龍徽章",
  "/items/star-traveler.svg": "星際旅者頭盔",
  "/items/phantom-blade.svg": "幻影彎刃",
  "/items/diamond-genesis-badge.svg": "鑽石創世徽章",
  "/items/adventurer-badge.svg": "冒險者徽章",
};

/** VIP 方案（模擬，不自動扣款） */
export const VIP_PLAN = {
  priceTwd: 149,
  days: 30,
  title: "VIP 月卡（30 天）",
  discountPercent: 10,
} as const;

/** 九折、整數四捨五入：回傳實付金額 */
export function discountedPrice(listAmount: number): number {
  return Math.floor((listAmount * 9 + 5) / 10);
}

/** 模擬現金消費回饋：每 NT$10 → 1 積分與 1 XP（無條件捨去） */
export function cashRewardPoints(paidAmount: number): number {
  return Math.floor(paidAmount / 10);
}

export function formatTwd(amount: number): string {
  return `NT$${amount.toLocaleString("zh-TW")}`;
}

export function formatPoints(amount: number): string {
  return `${amount.toLocaleString("zh-TW")} 積分`;
}

export function formatPrice(priceType: PriceType, amount: number): string {
  return priceType === "TWD" ? formatTwd(amount) : formatPoints(amount);
}
