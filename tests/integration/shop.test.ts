import { beforeAll, describe, expect, it } from "vitest";
import { POST as ordersPost } from "@/app/api/orders/route";
import { closeDb, getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { createProduct, updateProduct } from "@/lib/services/admin";
import { createCampaign, sendCampaign } from "@/lib/services/campaigns";
import { getAdminMetrics } from "@/lib/services/crm";
import { listAvailableCoupons, listShopProducts, placeOrder } from "@/lib/services/shop";
import { DAY_MS } from "@/lib/time";
import { count, createAdmin, createPlayer, ctx, json, key, ledgerMismatches, makeReq, productIdBySku, stockOf, userRow } from "../helpers/api";

const T0 = new Date("2026-12-07T04:00:00.000Z"); // 台北 12:00
const plus = (ms: number, base = T0) => new Date(base.getTime() + ms);
let adminId = 0;

function expectAppError(fn: () => unknown, status: number, code: string) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect({ status: (e as AppError).status, code: (e as AppError).code }).toEqual({ status, code });
    return;
  }
  throw new Error(`預期 ${status} ${code}，但沒有拋出錯誤`);
}

function snapshot(userId: number, sku: string) {
  return {
    points: userRow(userId).points,
    xp: userRow(userId).xp,
    stock: stockOf(sku),
    orders: count("SELECT COUNT(*) FROM orders WHERE user_id = ?", userId),
    assets: count("SELECT COUNT(*) FROM assets WHERE user_id = ?", userId),
    ledger: count("SELECT COUNT(*) FROM points_ledger WHERE user_id = ?", userId),
  };
}

const buy = (userId: number, sku: string, now = T0, couponId: number | null = null, idempotencyKey = key()) =>
  placeOrder(userId, { kind: "PRODUCT", productId: productIdBySku(sku), idempotencyKey, couponId }, now);

beforeAll(async () => {
  closeDb();
  adminId = (await createAdmin(plus(-DAY_MS))).id;
});

describe("積分兌換", () => {
  it("500 積分兌換星夜騎士：扣款正確、庫存 -1、訂單 +1、收藏 +1、XP 不變", async () => {
    const p = await createPlayer({ now: T0, points: 500, xp: 500 });
    const before = snapshot(p.id, "SKN-STARNIGHT-001");
    const res = await ordersPost(
      makeReq("POST", "/api/orders", { token: p.token, body: { kind: "PRODUCT", productId: productIdBySku("SKN-STARNIGHT-001"), idempotencyKey: key() } }),
      ctx(),
    );
    const { status, data } = await json<{ order: { paidAmount: number; priceType: string; pointsAwarded: number; isSimulated: boolean }; asset: { status: string; kind: string } }>(res);
    expect(status).toBe(201);
    expect(data.order).toMatchObject({ paidAmount: 500, priceType: "POINTS", pointsAwarded: 0, isSimulated: true });
    expect(data.asset).toMatchObject({ kind: "ITEM", status: "MOCK_ISSUED" });
    const after = snapshot(p.id, "SKN-STARNIGHT-001");
    expect(after).toEqual({ ...before, points: 0, stock: before.stock - 1, orders: before.orders + 1, assets: before.assets + 1, ledger: before.ledger + 1 });
    const entry = getDb().prepare("SELECT delta, reason, balance_after FROM points_ledger WHERE user_id = ? ORDER BY id DESC").get(p.id);
    expect(entry).toEqual({ delta: -500, reason: "POINTS_REDEMPTION", balance_after: 0 });

    // 已持有：再買一次（不同交易識別碼）→ 409，且沒有任何寫入
    const p2 = snapshot(p.id, "SKN-STARNIGHT-001");
    expectAppError(() => buy(p.id, "SKN-STARNIGHT-001"), 409, "ALREADY_OWNED");
    expect(snapshot(p.id, "SKN-STARNIGHT-001")).toEqual(p2);
  });

  it("餘額不足 → 409 INSUFFICIENT_POINTS，無部分寫入", async () => {
    const p = await createPlayer({ now: T0, points: 499, xp: 500 });
    const before = snapshot(p.id, "SKN-STARNIGHT-001");
    expectAppError(() => buy(p.id, "SKN-STARNIGHT-001"), 409, "INSUFFICIENT_POINTS");
    expect(snapshot(p.id, "SKN-STARNIGHT-001")).toEqual(before);
  });

  it("等級不足 → 403 LEVEL_REQUIRED，無部分寫入", async () => {
    const p = await createPlayer({ now: T0, points: 5000, xp: 999 });
    const before = snapshot(p.id, "BDG-GOLDDRAGON-001");
    expectAppError(() => buy(p.id, "BDG-GOLDDRAGON-001"), 403, "LEVEL_REQUIRED");
    expect(snapshot(p.id, "BDG-GOLDDRAGON-001")).toEqual(before);
    const view = listShopProducts(p.id, T0).find((x) => x.sku === "BDG-GOLDDRAGON-001")!;
    expect(view).toMatchObject({ canPurchase: false, lockReason: "LEVEL" });
  });

  it("售罄 → 409 SOLD_OUT；並行購買最後一件只成功一筆", async () => {
    createProduct(adminId, {
      sku: "TEST-LAST-ONE", title: "最後一件", description: "測試庫存", category: "BADGE", rarity: "RARE",
      imagePath: "/items/adventurer-badge.svg", priceType: "POINTS", priceAmount: 10, stock: 1, minLevel: "BRONZE", vipOnly: false, active: true,
    }, T0);
    const a = await createPlayer({ points: 100 });
    const b = await createPlayer({ points: 100 });
    const productId = productIdBySku("TEST-LAST-ONE");
    const results = await Promise.all(
      [a, b].map((p) => ordersPost(makeReq("POST", "/api/orders", { token: p.token, body: { kind: "PRODUCT", productId, idempotencyKey: key() } }), ctx())),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    const loser = await json(results.find((r) => r.status === 409)!);
    expect(loser.error?.code).toBe("SOLD_OUT");
    expect(stockOf("TEST-LAST-ONE")).toBe(0);
    expect(count("SELECT COUNT(*) FROM orders WHERE product_id = ?", productId)).toBe(1);
    expect(count("SELECT COUNT(*) FROM assets WHERE product_id = ?", productId)).toBe(1);
    expect(userRow(a.id).points + userRow(b.id).points).toBe(190);
  });

  it("下架商品不可購買、也不在商城列出", async () => {
    createProduct(adminId, {
      sku: "TEST-OFF-SHELF", title: "下架測試", description: "x", category: "BADGE", rarity: "COMMON",
      imagePath: "/items/adventurer-badge.svg", priceType: "POINTS", priceAmount: 10, stock: 5, minLevel: "BRONZE", vipOnly: false, active: true,
    }, T0);
    updateProduct(adminId, productIdBySku("TEST-OFF-SHELF"), { active: false }, T0);
    const p = await createPlayer({ now: T0, points: 100 });
    expectAppError(() => buy(p.id, "TEST-OFF-SHELF"), 409, "PRODUCT_INACTIVE");
    expect(listShopProducts(p.id, T0).some((x) => x.sku === "TEST-OFF-SHELF")).toBe(false);
  });

  it("交易中途失敗會整筆回滾（模擬發放資產時資料庫錯誤）", async () => {
    const p = await createPlayer({ now: T0, points: 1000, xp: 0 });
    // 只針對這位玩家的臨時 trigger（只存在於這個測試的記憶體資料庫連線）
    getDb().exec(
      `CREATE TEMP TRIGGER fail_asset_${p.id} BEFORE INSERT ON assets WHEN NEW.user_id = ${p.id} AND NEW.kind = 'ITEM'
       BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;`,
    );
    const before = snapshot(p.id, "WPN-LEGEND-001");
    expect(() => buy(p.id, "WPN-LEGEND-001")).toThrow(/simulated failure/);
    expect(snapshot(p.id, "WPN-LEGEND-001")).toEqual(before);
  });
});

describe("冪等（idempotency key）", () => {
  it("同一識別碼重送只回傳原訂單，不重複扣款；用在不同商品 → 409", async () => {
    const p = await createPlayer({ now: T0, points: 1000, xp: 0 });
    const k = key("idem");
    const first = buy(p.id, "WPN-LEGEND-001", T0, null, k);
    const second = buy(p.id, "WPN-LEGEND-001", plus(1000), null, k);
    expect(second.replayed).toBe(true);
    expect(second.order.id).toBe(first.order.id);
    expect(userRow(p.id).points).toBe(700);
    expect(count("SELECT COUNT(*) FROM orders WHERE user_id = ?", p.id)).toBe(1);
    expectAppError(() => buy(p.id, "SKN-STARTRAVELER-001", T0, null, k), 409, "IDEMPOTENCY_KEY_REUSED");

    // API 重送回 200（非 201），訂單相同
    const body = { kind: "PRODUCT", productId: productIdBySku("SKN-STARTRAVELER-001"), idempotencyKey: key("api") };
    const r1 = await json<{ order: { id: number }; replayed: boolean }>(await ordersPost(makeReq("POST", "/api/orders", { token: p.token, body }), ctx()));
    const r2 = await json<{ order: { id: number }; replayed: boolean }>(await ordersPost(makeReq("POST", "/api/orders", { token: p.token, body }), ctx()));
    expect([r1.status, r2.status]).toEqual([201, 200]);
    expect(r2.data.replayed).toBe(true);
    expect(r2.data.order.id).toBe(r1.data.order.id);
  });
});

describe("NT$ 模擬購買、VIP 與優惠券", () => {
  it("無折扣購買 NT$199：+19 積分／XP，營收 +199；積分訂單不計入營收", async () => {
    const p = await createPlayer({ now: T0, points: 300, xp: 0 });
    const revenueBefore = getAdminMetrics(plus(60_000)).revenueTotal;
    const r = buy(p.id, "SKN-STARTRAVELER-001", T0);
    expect(r.order).toMatchObject({ listAmount: 199, discountAmount: 0, paidAmount: 199, discountType: null, pointsAwarded: 19, xpAwarded: 19, isSimulated: true });
    expect(userRow(p.id)).toMatchObject({ points: 319, xp: 19 });
    expect(getAdminMetrics(plus(60_000)).revenueTotal).toBe(revenueBefore + 199);

    buy(p.id, "WPN-LEGEND-001", T0); // 300 積分兌換
    expect(getAdminMetrics(plus(60_000)).revenueTotal).toBe(revenueBefore + 199);
  });

  it("VIP 30 天：續期從 max(now, 到期日) 起算；VIP 本身不給積分", async () => {
    const p = await createPlayer({ now: T0 });
    const v1 = placeOrder(p.id, { kind: "VIP", idempotencyKey: key() }, T0);
    expect(v1.order).toMatchObject({ kind: "VIP", paidAmount: 149, pointsAwarded: 0, xpAwarded: 0 });
    expect(v1.vipExpiresAt).toBe(plus(30 * DAY_MS).toISOString());

    const v2 = placeOrder(p.id, { kind: "VIP", idempotencyKey: key() }, plus(10 * DAY_MS));
    expect(v2.vipExpiresAt).toBe(plus(60 * DAY_MS).toISOString()); // 從原到期日再加 30 天

    const late = plus(61 * DAY_MS);
    const v3 = placeOrder(p.id, { kind: "VIP", idempotencyKey: key() }, late);
    expect(v3.vipExpiresAt).toBe(plus(30 * DAY_MS, late).toISOString()); // 已過期 → 從現在起算
    expect(userRow(p.id).points).toBe(0);
  });

  it("VIP 購買 NT$ 商品 9 折；VIP 到期後恢復原價", async () => {
    const p = await createPlayer({ now: T0, xp: 500 });
    placeOrder(p.id, { kind: "VIP", idempotencyKey: key() }, T0);
    const r = buy(p.id, "WPN-PHANTOM-001", plus(60_000));
    expect(r.order).toMatchObject({ listAmount: 299, discountAmount: 30, paidAmount: 269, discountType: "VIP", pointsAwarded: 26 });
    const view = listShopProducts(p.id, plus(60_000)).find((x) => x.sku === "SKN-STARTRAVELER-001")!;
    expect(view.vipPrice).toBe(179);

    const expired = plus(31 * DAY_MS);
    const r2 = buy(p.id, "SKN-STARTRAVELER-001", expired);
    expect(r2.order).toMatchObject({ paidAmount: 199, discountType: null });
  });

  it("VIP 限定商品：非 VIP 403，VIP 可購買", async () => {
    createProduct(adminId, {
      sku: "TEST-VIP-ONLY", title: "VIP 限定", description: "x", category: "CHARACTER_SKIN", rarity: "EPIC",
      imagePath: "/items/star-traveler.svg", priceType: "TWD", priceAmount: 100, stock: 5, minLevel: "BRONZE", vipOnly: true, active: true,
    }, T0);
    const p = await createPlayer({ now: T0 });
    expectAppError(() => buy(p.id, "TEST-VIP-ONLY"), 403, "VIP_REQUIRED");
    placeOrder(p.id, { kind: "VIP", idempotencyKey: key() }, T0);
    expect(buy(p.id, "TEST-VIP-ONLY", plus(1000)).order).toMatchObject({ paidAmount: 90, discountType: "VIP" });
  });

  it("一次性九折券：本人、未過期、未使用；交易中核銷；不可疊加 VIP；不可用於積分商品", async () => {
    const owner = await createPlayer({ now: plus(-DAY_MS), xp: 500, points: 1000 });
    const other = await createPlayer({ now: plus(-DAY_MS) });
    const vipUser = await createPlayer({ now: plus(-DAY_MS), xp: 500 });
    placeOrder(vipUser.id, { kind: "VIP", idempotencyKey: key() }, plus(-DAY_MS));

    const c = createCampaign(adminId, { title: "九折券", message: "x", segment: "ALL", couponEnabled: true, expiresAt: plus(DAY_MS).toISOString() }, T0);
    sendCampaign(adminId, c.id, T0);
    const couponOf = (userId: number) =>
      getDb().prepare("SELECT id FROM campaign_recipients WHERE campaign_id = ? AND user_id = ?").pluck().get(c.id, userId) as number;
    const ownerCoupon = couponOf(owner.id);
    expect(listAvailableCoupons(owner.id, T0).map((x) => x.id)).toContain(ownerCoupon);

    // 不可用於積分商品
    expectAppError(() => buy(owner.id, "WPN-LEGEND-001", T0, ownerCoupon), 400, "COUPON_NOT_APPLICABLE");
    // 不可使用他人的券
    expectAppError(() => buy(other.id, "SKN-STARTRAVELER-001", T0, ownerCoupon), 400, "COUPON_INVALID");
    // VIP 不可疊加，且券不會被消耗
    const vipCoupon = couponOf(vipUser.id);
    expectAppError(() => buy(vipUser.id, "SKN-STARTRAVELER-001", T0, vipCoupon), 400, "COUPON_NOT_STACKABLE");
    expect(listAvailableCoupons(vipUser.id, T0).map((x) => x.id)).toContain(vipCoupon);

    // 正確使用：實付 179，訂單與券互相連結
    const r = buy(owner.id, "SKN-STARTRAVELER-001", T0, ownerCoupon);
    expect(r.order).toMatchObject({ paidAmount: 179, discountAmount: 20, discountType: "COUPON", couponId: ownerCoupon, pointsAwarded: 17 });
    const used = getDb().prepare("SELECT coupon_used_at, order_id FROM campaign_recipients WHERE id = ?").get(ownerCoupon) as { coupon_used_at: string; order_id: number };
    expect(used.order_id).toBe(r.order.id);
    expect(used.coupon_used_at).not.toBeNull();
    // 只能用一次
    expectAppError(() => buy(owner.id, "WPN-PHANTOM-001", T0, ownerCoupon), 409, "COUPON_USED");
    expect(listAvailableCoupons(owner.id, T0).map((x) => x.id)).not.toContain(ownerCoupon);

    // 過期後不可用、也不再列為可用
    const otherCoupon = couponOf(other.id);
    const afterExpiry = plus(DAY_MS + 1000);
    expect(listAvailableCoupons(other.id, afterExpiry)).toHaveLength(0);
    expectAppError(() => buy(other.id, "SKN-STARTRAVELER-001", afterExpiry, otherCoupon), 400, "COUPON_EXPIRED");
  });
});

describe("整體一致性", () => {
  it("帳本加總＝積分／XP；庫存＝初始供應－已售；每筆商品訂單都有收藏資產", () => {
    expect(ledgerMismatches()).toEqual([]);
    const stockMismatch = count(
      `SELECT COUNT(*) FROM products p WHERE p.stock_remaining <>
         p.initial_supply - (SELECT COUNT(*) FROM orders o WHERE o.product_id = p.id AND o.status = 'COMPLETED')`,
    );
    expect(stockMismatch).toBe(0);
    const orphan = count(
      "SELECT COUNT(*) FROM orders o WHERE o.kind = 'PRODUCT' AND NOT EXISTS (SELECT 1 FROM assets a WHERE a.source_order_id = o.id)",
    );
    expect(orphan).toBe(0);
    expect(count("SELECT COUNT(*) FROM orders WHERE is_simulated <> 1")).toBe(0);
  });
});
