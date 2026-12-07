import { z } from "zod";
import { PRODUCT_IMAGES } from "@/lib/domain/catalog";

/** 所有 API 輸入的 zod schema。寫入用 schema 一律 strict：多餘欄位（價格、積分、角色…）直接 400。 */

export const categorySchema = z.enum(["WEAPON_SKIN", "CHARACTER_SKIN", "BADGE"]);
export const raritySchema = z.enum(["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"]);
export const levelSchema = z.enum(["BRONZE", "SILVER", "GOLD", "DIAMOND"]);
export const segmentSchema = z.enum(["ALL", "NEW", "ACTIVE", "HIGH_VALUE", "AT_RISK", "VIP"]);

const email = z
  .string()
  .trim()
  .min(3, "請輸入 Email")
  .max(254, "Email 太長")
  .pipe(z.email({ message: "Email 格式不正確" }));

export const passwordSchema = z
  .string()
  .min(8, "密碼至少 8 個字元")
  .max(72, "密碼最多 72 個字元")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "密碼需同時包含英文字母與數字");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "請輸入暱稱")
  .max(20, "暱稱最多 20 個字")
  .refine((v) => !/[<>]/.test(v), "暱稱不可包含 < 或 >");

export const registerSchema = z.strictObject({
  email,
  password: passwordSchema,
  displayName: displayNameSchema,
  preferenceCategory: categorySchema.nullable().optional(),
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, "請輸入密碼").max(200),
});

export const preferencesSchema = z
  .strictObject({
    displayName: displayNameSchema.optional(),
    preferenceCategory: categorySchema.nullable().optional(),
  })
  .refine((v) => v.displayName !== undefined || v.preferenceCategory !== undefined, "沒有要更新的欄位");

export const idempotencyKeySchema = z
  .string()
  .min(8, "idempotencyKey 長度不足")
  .max(100)
  .regex(/^[A-Za-z0-9_-]+$/, "idempotencyKey 格式錯誤");

export const orderSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("PRODUCT"),
    productId: z.number().int().positive(),
    idempotencyKey: idempotencyKeySchema,
    couponId: z.number().int().positive().nullable().optional(),
  }),
  z.strictObject({
    kind: z.literal("VIP"),
    idempotencyKey: idempotencyKeySchema,
  }),
]);

export const adventureCompleteSchema = z.strictObject({
  answers: z.record(z.string().max(40), z.string().max(10)),
});

export const advancedCompleteSchema = z.strictObject({
  path: z.array(z.string().max(20)).min(1).max(5),
});

export const productCreateSchema = z.strictObject({
  sku: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Z0-9-]+$/, "SKU 只能使用大寫英文、數字與 -"),
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(300),
  category: categorySchema,
  rarity: raritySchema,
  imagePath: z.enum(PRODUCT_IMAGES),
  priceType: z.enum(["POINTS", "TWD"]),
  priceAmount: z.number().int().min(1).max(100000),
  stock: z.number().int().min(0).max(100000),
  minLevel: levelSchema,
  vipOnly: z.boolean(),
  active: z.boolean(),
});

export const productUpdateSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(60).optional(),
    description: z.string().trim().min(1).max(300).optional(),
    priceAmount: z.number().int().min(1).max(100000).optional(),
    stockRemaining: z.number().int().min(0).max(100000).optional(),
    minLevel: levelSchema.optional(),
    vipOnly: z.boolean().optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "沒有要更新的欄位");

export const campaignCreateSchema = z.strictObject({
  title: z.string().trim().min(1, "請輸入標題").max(60),
  message: z.string().trim().min(1, "請輸入內容").max(500),
  segment: segmentSchema,
  couponEnabled: z.boolean(),
  expiresAt: z.iso.datetime({ offset: true, message: "有效期限格式錯誤" }),
});

// ---------------------------------------------------------------- 後台查詢參數（API 與頁面共用）

export const adminMemberQuerySchema = z.object({
  q: z.string().max(100).optional(),
  segment: segmentSchema.optional(),
  level: z.union([levelSchema, z.literal("ALL")]).optional(),
  sort: z.enum(["created", "lastLogin", "xp", "points", "spend"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});

export const adminOrderQuerySchema = z.object({
  q: z.string().max(100).optional(),
  priceType: z.enum(["ALL", "POINTS", "TWD"]).optional(),
  kind: z.enum(["ALL", "PRODUCT", "VIP"]).optional(),
});

export const adminAssetQuerySchema = z.object({
  status: z.enum(["ALL", "MOCK_ISSUED", "ELIGIBLE", "PENDING", "CONFIRMED", "FAILED"]).optional(),
  kind: z.enum(["ALL", "MEMBERSHIP", "BADGE", "ITEM"]).optional(),
});

export const campaignPreviewSchema = z.strictObject({
  segment: segmentSchema,
});

export const walletNonceSchema = z.strictObject({
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/, "錢包地址格式錯誤"),
  chainId: z.number().int().positive(),
});

export const walletVerifySchema = z.strictObject({
  nonce: z.string().min(16).max(128),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/, "簽章格式錯誤"),
});
