import { beforeAll, describe, expect, it } from "vitest";
import { POST as campaignPreviewById } from "@/app/api/admin/campaigns/[id]/preview/route";
import { POST as campaignSendRoute } from "@/app/api/admin/campaigns/[id]/send/route";
import { POST as campaignPreview } from "@/app/api/admin/campaigns/preview/route";
import { POST as campaignCreateRoute } from "@/app/api/admin/campaigns/route";
import { GET as memberDetailRoute } from "@/app/api/admin/members/[id]/route";
import { GET as membersRoute } from "@/app/api/admin/members/route";
import { DELETE as productDelete, PATCH as productPatch } from "@/app/api/admin/products/[id]/route";
import { POST as productCreate } from "@/app/api/admin/products/route";
import { GET as notificationsRoute } from "@/app/api/notifications/route";
import { closeDb, getDb } from "@/lib/db";
import type { Category } from "@/lib/domain/catalog";
import { AppError } from "@/lib/errors";
import { createCampaign, getCampaignStats, listNotifications, markNotification, sendCampaign } from "@/lib/services/campaigns";
import { derivePreference, getAdminMetrics, getRecommendations, membersInSegment, segmentsFor } from "@/lib/services/crm";
import { listAvailableCoupons, placeOrder } from "@/lib/services/shop";
import { recordDailyActivity } from "@/lib/services/users";
import { DAY_MS } from "@/lib/time";
import { createAdmin, createPlayer, ctx, json, key, makeReq, productIdBySku } from "../helpers/api";

const NOW = new Date("2026-12-07T04:00:00.000Z"); // 台北 2026-12-07 12:00
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const later = (ms: number) => new Date(NOW.getTime() + ms);
const buy = (userId: number, sku: string, at: Date, couponId: number | null = null) =>
  placeOrder(userId, { kind: "PRODUCT", productId: productIdBySku(sku), idempotencyKey: key(), couponId }, at);

describe("分群臨界值（純函式）", () => {
  const base = {
    createdAt: "2026-01-01T00:00:00.000Z",
    lastLoginAt: NOW.toISOString(),
    lastActiveDate: "2026-12-07",
    totalSpend: 0,
    vipExpiresAt: null as string | null,
  };

  it("新會員：註冊未滿 7 天", () => {
    expect(segmentsFor({ ...base, createdAt: ago(7 * DAY_MS - 1000).toISOString() }, NOW)).toContain("NEW");
    expect(segmentsFor({ ...base, createdAt: ago(7 * DAY_MS).toISOString() }, NOW)).not.toContain("NEW");
  });

  it("活躍：最近 7 個台北日期（含今天）有登入", () => {
    expect(segmentsFor({ ...base, lastActiveDate: "2026-12-01" }, NOW)).toContain("ACTIVE");
    expect(segmentsFor({ ...base, lastActiveDate: "2026-11-30" }, NOW)).not.toContain("ACTIVE");
    expect(segmentsFor({ ...base, lastActiveDate: null }, NOW)).not.toContain("ACTIVE");
  });

  it("高價值：累計模擬現金實付 ≥ NT$500", () => {
    expect(segmentsFor({ ...base, totalSpend: 499 }, NOW)).not.toContain("HIGH_VALUE");
    expect(segmentsFor({ ...base, totalSpend: 500 }, NOW)).toContain("HIGH_VALUE");
  });

  it("流失風險：最近登入距今 ≥ 14 天；從未登入以註冊時間計", () => {
    expect(segmentsFor({ ...base, lastLoginAt: ago(14 * DAY_MS).toISOString() }, NOW)).toContain("AT_RISK");
    expect(segmentsFor({ ...base, lastLoginAt: ago(14 * DAY_MS - 1000).toISOString() }, NOW)).not.toContain("AT_RISK");
    expect(segmentsFor({ ...base, lastLoginAt: null, createdAt: ago(14 * DAY_MS).toISOString() }, NOW)).toContain("AT_RISK");
    expect(segmentsFor({ ...base, lastLoginAt: null, createdAt: ago(13 * DAY_MS).toISOString() }, NOW)).not.toContain("AT_RISK");
  });

  it("VIP：到期時間晚於現在（等於現在即不算）", () => {
    expect(segmentsFor({ ...base, vipExpiresAt: later(1000).toISOString() }, NOW)).toContain("VIP");
    expect(segmentsFor({ ...base, vipExpiresAt: NOW.toISOString() }, NOW)).not.toContain("VIP");
  });

  it("分群可以重疊", () => {
    const s = segmentsFor({ ...base, createdAt: ago(DAY_MS).toISOString(), totalSpend: 800, vipExpiresAt: later(DAY_MS).toISOString() }, NOW);
    expect(s).toEqual(["NEW", "ACTIVE", "HIGH_VALUE", "VIP"]);
  });

  it("喜好：明確設定優先；否則依收藏最多類別；同分依固定順序", () => {
    expect(derivePreference("BADGE", new Map<Category, number>([["WEAPON_SKIN", 5]]))).toEqual({ category: "BADGE", source: "PROFILE" });
    expect(derivePreference(null, new Map<Category, number>([["BADGE", 2], ["CHARACTER_SKIN", 1]]))).toEqual({ category: "BADGE", source: "BEHAVIOR" });
    expect(derivePreference(null, new Map<Category, number>([["BADGE", 1], ["WEAPON_SKIN", 1]]))).toEqual({ category: "WEAPON_SKIN", source: "BEHAVIOR" });
    expect(derivePreference(null, undefined)).toEqual({ category: null, source: null });
  });
});

describe("KPI 依資料庫紀錄變化", () => {
  let p: { id: number; token: string };

  beforeAll(async () => {
    closeDb();
    await createAdmin(ago(30 * DAY_MS)); // 管理員不應被計入會員
  });

  it("沒有會員時比率顯示 N/A（null），營收為 0", () => {
    const m = getAdminMetrics(NOW);
    expect(m).toMatchObject({ totalMembers: 0, todayActive: 0, activeRate7: null, revenueTotal: 0 });
    expect(m.retention.rate).toBeNull();
    expect(m.revenue7d).toHaveLength(7);
    expect(m.revenue7d.every((d) => d.amount === 0)).toBe(true);
  });

  it("註冊、購買、兌換、VIP 逐步反映在 KPI；管理員不計入會員", async () => {
    p = await createPlayer({ now: ago(2 * 60 * 60_000), points: 1000, xp: 0 });
    let m = getAdminMetrics(NOW);
    expect(m).toMatchObject({ totalMembers: 1, todayActive: 1, active7: 1, activeRate7: 1, newMembers7: 1 });

    buy(p.id, "SKN-STARTRAVELER-001", ago(60 * 60_000));
    m = getAdminMetrics(NOW);
    expect(m.revenueTotal).toBe(199);
    expect(m.revenue7d.at(-1)).toEqual({ date: "2026-12-07", amount: 199 });
    expect(m.cashOrders).toBe(1);

    buy(p.id, "WPN-LEGEND-001", ago(50 * 60_000));
    m = getAdminMetrics(NOW);
    expect(m.revenueTotal).toBe(199); // 積分訂單不算營收
    expect(m.pointsOrders).toBe(1);
    expect(m.pointsRedeemed).toBe(300);

    placeOrder(p.id, { kind: "VIP", idempotencyKey: key() }, ago(40 * 60_000));
    m = getAdminMetrics(NOW);
    expect(m.revenueTotal).toBe(348);
    expect(m.vipActive).toBe(1);
    expect(m.segments.find((s) => s.segment === "HIGH_VALUE")!.count).toBe(0); // 348 < 500
    expect(m.nft).toMatchObject({ entitlements: 3, mockIssued: 3, confirmed: 0 }); // 會員卡 + 2 件商品；沒有真 NFT
    expect(m.levelDistribution.find((l) => l.code === "BRONZE")!.count).toBe(1);
    expect(m.recentOrders[0].memberEmail).toBe(getDb().prepare("SELECT email FROM users WHERE id = ?").pluck().get(p.id));
  });

  it("7 日回訪率只計已滿觀察期的 cohort", async () => {
    // 20 天前註冊、第 3 天回訪 → 計入且回訪；3 天前註冊 → 未滿觀察期不計
    const returned = await createPlayer({ now: ago(20 * DAY_MS) });
    recordDailyActivity(getDb(), returned.id, ago(17 * DAY_MS));
    await createPlayer({ now: ago(25 * DAY_MS) }); // 註冊後未再回來
    const m = getAdminMetrics(NOW);
    expect(m.retention.cohortSize).toBe(2);
    expect(m.retention.returned).toBe(1);
    expect(m.retention.rate).toBe(0.5);
    expect(m.retention.note).toMatch(/樣本數小/);
  });
});

describe("站內行銷：受眾快照、不重送、追蹤用券", () => {
  let adminId = 0;
  beforeAll(async () => {
    closeDb();
    adminId = (await createAdmin(ago(60 * DAY_MS))).id;
  });

  it("送出時重新計算受眾並寫入快照；重送只補發新符合的會員", async () => {
    const a = await createPlayer({ now: ago(2 * DAY_MS) });
    const b = await createPlayer({ now: ago(3 * DAY_MS) });
    const old = await createPlayer({ now: ago(40 * DAY_MS) });
    recordDailyActivity(getDb(), old.id, ago(DAY_MS));

    const c = createCampaign(adminId, { title: "新會員歡迎禮", message: "歡迎！", segment: "NEW", couponEnabled: false, expiresAt: later(7 * DAY_MS).toISOString() }, NOW);
    expect(c.status).toBe("DRAFT");
    const first = sendCampaign(adminId, c.id, NOW);
    expect(first).toMatchObject({ newlyDelivered: 2, totalRecipients: 2 });
    const again = sendCampaign(adminId, c.id, later(60_000));
    expect(again).toMatchObject({ newlyDelivered: 0, totalRecipients: 2 });

    const fresh = await createPlayer({ now: later(2 * 60_000) });
    const third = sendCampaign(adminId, c.id, later(3 * 60_000));
    expect(third).toMatchObject({ newlyDelivered: 1, totalRecipients: 3 });

    // 只有快照中的會員看得到通知
    expect(listNotifications(a.id, NOW).map((n) => n.campaignId)).toContain(c.id);
    expect(listNotifications(b.id, NOW).map((n) => n.campaignId)).toContain(c.id);
    expect(listNotifications(fresh.id, later(4 * 60_000)).map((n) => n.campaignId)).toContain(c.id);
    expect(listNotifications(old.id, NOW).map((n) => n.campaignId)).not.toContain(c.id);

    // 已讀與點擊（點擊同時視為已讀）
    const rid = listNotifications(a.id, NOW).find((n) => n.campaignId === c.id)!.id;
    markNotification(a.id, rid, "click", later(5 * 60_000));
    const stats = getCampaignStats(c.id);
    expect(stats).toMatchObject({ recipients: 3, read: 1, clicked: 1, couponOrders: 0 });
    expect(stats.readRate).toBeCloseTo(1 / 3);
    expect(stats.conversionRate).toBe(0);
  });

  it("流失風險回歸券：會員登入前已在快照，登入後仍可看到並使用；用券訂單可追蹤", async () => {
    const atRisk = await createPlayer({ now: ago(40 * DAY_MS), xp: 0 });
    getDb().prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(ago(20 * DAY_MS).toISOString(), atRisk.id);
    const active = await createPlayer({ now: ago(30 * DAY_MS) });
    recordDailyActivity(getDb(), active.id, ago(DAY_MS));

    expect(membersInSegment("AT_RISK", NOW).map((m) => m.id)).toContain(atRisk.id);
    expect(membersInSegment("AT_RISK", NOW).map((m) => m.id)).not.toContain(active.id);

    const c = createCampaign(adminId, { title: "14 天未登入回歸券", message: "回來看看！", segment: "AT_RISK", couponEnabled: true, expiresAt: later(7 * DAY_MS).toISOString() }, NOW);
    const sent = sendCampaign(adminId, c.id, NOW);
    expect(sent.totalRecipients).toBeGreaterThanOrEqual(1);

    // 會員回來登入 → 不再是流失風險，但券仍在
    const back = later(60 * 60_000);
    recordDailyActivity(getDb(), atRisk.id, back);
    expect(membersInSegment("AT_RISK", back).map((m) => m.id)).not.toContain(atRisk.id);
    const coupon = listNotifications(atRisk.id, back).find((n) => n.campaignId === c.id)!;
    expect(coupon.coupon?.status).toBe("AVAILABLE");
    expect(listAvailableCoupons(atRisk.id, back).map((x) => x.id)).toContain(coupon.id);

    const order = buy(atRisk.id, "SKN-STARTRAVELER-001", back, coupon.id);
    expect(order.order.paidAmount).toBe(179);
    const stats = getCampaignStats(c.id);
    expect(stats.couponOrders).toBe(1);
    expect(stats.couponUsers).toBe(1);
    expect(stats.conversionRate).toBeCloseTo(1 / stats.recipients);
    expect(listNotifications(atRisk.id, back).find((n) => n.campaignId === c.id)!.coupon?.status).toBe("USED");
  });

  it("沒有收件人時轉換率為 N/A（null）；過期活動不可送出；有效期限需晚於現在", () => {
    const c = createCampaign(adminId, { title: "VIP 專屬", message: "x", segment: "VIP", couponEnabled: true, expiresAt: later(DAY_MS).toISOString() }, NOW);
    sendCampaign(adminId, c.id, NOW);
    const stats = getCampaignStats(c.id);
    expect(stats.recipients).toBe(0);
    expect(stats.conversionRate).toBeNull();
    expect(stats.readRate).toBeNull();

    const soon = createCampaign(adminId, { title: "即將過期", message: "x", segment: "ALL", couponEnabled: false, expiresAt: later(60_000).toISOString() }, NOW);
    expect(() => sendCampaign(adminId, soon.id, later(2 * 60_000))).toThrow(AppError);
    expect(() => createCampaign(adminId, { title: "過去", message: "x", segment: "ALL", couponEnabled: false, expiresAt: ago(1000).toISOString() }, NOW)).toThrow(AppError);
  });
});

describe("個人化推薦", () => {
  beforeAll(() => {
    closeDb();
  });

  it("只推薦可購買（符合等級、未持有、有庫存）的商品，偏好類別優先並附理由", async () => {
    const p = await createPlayer({ now: NOW, points: 400, xp: 0, preference: "CHARACTER_SKIN" });
    const recs = getRecommendations(p.id, NOW);
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(["SKN-STARNIGHT-001", "BDG-GOLDDRAGON-001", "WPN-PHANTOM-001", "BDG-DIAMOND-GENESIS-001"]).not.toContain(r.product.sku);
      expect(r.reasons.length).toBeGreaterThan(0);
    }
    expect(recs[0].product.category).toBe("CHARACTER_SKIN");
    expect(recs[0].reasons.join(" ")).toMatch(/偏好/);

    buy(p.id, "SKN-STARTRAVELER-001", NOW);
    expect(getRecommendations(p.id, NOW).map((r) => r.product.sku)).not.toContain("SKN-STARTRAVELER-001");
  });

  it("沒有明確偏好時依收藏行為推導", async () => {
    const p = await createPlayer({ now: NOW, points: 300, xp: 0 });
    buy(p.id, "WPN-LEGEND-001", NOW);
    const recs = getRecommendations(p.id, NOW);
    expect(recs.every((r) => r.product.sku !== "WPN-LEGEND-001")).toBe(true);
    const stats = membersInSegment("ALL", NOW).find((m) => m.id === p.id)!;
    expect(stats).toMatchObject({ derivedPreference: "WEAPON_SKIN", preferenceSource: "BEHAVIOR" });
  });
});

describe("後台 API", () => {
  let admin: { id: number; token: string };
  let player: { id: number; token: string };

  beforeAll(async () => {
    closeDb();
    admin = await createAdmin(ago(30 * DAY_MS));
    player = await createPlayer({ email: "searchme@example.test", name: "搜尋目標", points: 500, xp: 500 });
    await createPlayer({ email: "other@example.test", points: 0 });
  });

  it("會員搜尋、篩選、排序；不合法參數 400", async () => {
    const res = await json<{ total: number; members: { email: string }[] }>(
      await membersRoute(makeReq("GET", "/api/admin/members?q=searchme", { token: admin.token }), ctx()),
    );
    expect(res.status).toBe(200);
    expect(res.data.members.map((m) => m.email)).toEqual(["searchme@example.test"]);

    const sorted = await json<{ members: { points: number }[] }>(
      await membersRoute(makeReq("GET", "/api/admin/members?sort=points&dir=desc", { token: admin.token }), ctx()),
    );
    expect(sorted.data.members.map((m) => m.points)).toEqual([500, 0]);

    const bad = await membersRoute(makeReq("GET", "/api/admin/members?segment=BOGUS", { token: admin.token }), ctx());
    expect(bad.status).toBe(400);

    const detail = await json<{ stats: { email: string }; tags: string[] }>(
      await memberDetailRoute(makeReq("GET", `/api/admin/members/${player.id}`, { token: admin.token }), ctx({ id: String(player.id) })),
    );
    expect(detail.status).toBe(200);
    expect(detail.data.stats.email).toBe("searchme@example.test");
    expect(detail.data.tags).toContain("白銀會員");
  });

  it("商品：新增、SKU 重複 409、改價只影響之後的訂單、有交易的商品不可刪除", async () => {
    const create = (sku: string, extra: Record<string, unknown> = {}) =>
      productCreate(
        makeReq("POST", "/api/admin/products", {
          token: admin.token,
          body: {
            sku, title: "測試徽章", description: "後台新增", category: "BADGE", rarity: "RARE", imagePath: "/items/adventurer-badge.svg",
            priceType: "POINTS", priceAmount: 50, stock: 3, minLevel: "BRONZE", vipOnly: false, active: true, ...extra,
          },
        }),
        ctx(),
      );
    const created = await json<{ product: { id: number; initialSupply: number } }>(await create("TEST-BADGE-001"));
    expect(created.status).toBe(201);
    expect(created.data.product.initialSupply).toBe(3);
    expect((await json(await create("TEST-BADGE-001"))).error?.code).toBe("SKU_TAKEN");
    expect((await create("TEST-BADGE-002", { soldCount: 5 })).status).toBe(400);

    const id = created.data.product.id;
    const order = placeOrder(player.id, { kind: "PRODUCT", productId: id, idempotencyKey: key() });
    expect(order.order.paidAmount).toBe(50);

    const patched = await json<{ product: { priceAmount: number; stockRemaining: number; initialSupply: number } }>(
      await productPatch(makeReq("PATCH", `/api/admin/products/${id}`, { token: admin.token, body: { priceAmount: 80, stockRemaining: 10 } }), ctx({ id: String(id) })),
    );
    expect(patched.data.product).toMatchObject({ priceAmount: 80, stockRemaining: 10, initialSupply: 11 }); // 已售 1 + 新庫存 10
    const snapshotPrice = getDb().prepare("SELECT paid_amount FROM orders WHERE id = ?").pluck().get(order.order.id);
    expect(snapshotPrice).toBe(50); // 既有訂單保留價格快照

    const del = await json(await productDelete(makeReq("DELETE", `/api/admin/products/${id}`, { token: admin.token }), ctx({ id: String(id) })));
    expect(del.status).toBe(409);
    expect(del.error?.code).toBe("PRODUCT_HAS_ORDERS");

    const unused = await json<{ product: { id: number } }>(await create("TEST-BADGE-003"));
    const ok = await productDelete(makeReq("DELETE", `/api/admin/products/${unused.data.product.id}`, { token: admin.token }), ctx({ id: String(unused.data.product.id) }));
    expect(ok.status).toBe(200);
  });

  it("活動：建立 → 預覽人數 → 送出 → 玩家收到通知；重送不重複", async () => {
    const preview = await json<{ count: number }>(
      await campaignPreview(makeReq("POST", "/api/admin/campaigns/preview", { token: admin.token, body: { segment: "ALL" } }), ctx()),
    );
    expect(preview.data.count).toBe(2);

    const created = await json<{ campaign: { id: number; status: string } }>(
      await campaignCreateRoute(
        makeReq("POST", "/api/admin/campaigns", {
          token: admin.token,
          body: { title: "全體九折券", message: "限時九折", segment: "ALL", couponEnabled: true, expiresAt: new Date(Date.now() + 3 * DAY_MS).toISOString() },
        }),
        ctx(),
      ),
    );
    expect(created.status).toBe(201);
    const id = String(created.data.campaign.id);
    const pv = await json<{ preview: { count: number } }>(await campaignPreviewById(makeReq("POST", `/api/admin/campaigns/${id}/preview`, { token: admin.token }), ctx({ id })));
    expect(pv.data.preview.count).toBe(2);

    const s1 = await json<{ newlyDelivered: number; campaign: { status: string; recipients: number } }>(
      await campaignSendRoute(makeReq("POST", `/api/admin/campaigns/${id}/send`, { token: admin.token }), ctx({ id })),
    );
    expect(s1.data).toMatchObject({ newlyDelivered: 2, campaign: { status: "SENT", recipients: 2 } });
    const s2 = await json<{ newlyDelivered: number }>(await campaignSendRoute(makeReq("POST", `/api/admin/campaigns/${id}/send`, { token: admin.token }), ctx({ id })));
    expect(s2.data.newlyDelivered).toBe(0);

    const notes = await json<{ unread: number; notifications: { title: string; coupon: { status: string } | null }[] }>(
      await notificationsRoute(makeReq("GET", "/api/notifications", { token: player.token }), ctx()),
    );
    expect(notes.data.unread).toBe(1);
    expect(notes.data.notifications[0]).toMatchObject({ title: "全體九折券", coupon: { status: "AVAILABLE" } });

    const badExpiry = await campaignCreateRoute(
      makeReq("POST", "/api/admin/campaigns", { token: admin.token, body: { title: "x", message: "x", segment: "ALL", couponEnabled: false, expiresAt: "明天" } }),
      ctx(),
    );
    expect(badExpiry.status).toBe(400);
  });
});
