import { beforeAll, describe, expect, it } from "vitest";
import { GET as adminAssets } from "@/app/api/admin/assets/route";
import { POST as sendCampaignRoute } from "@/app/api/admin/campaigns/[id]/send/route";
import { GET as adminCampaigns, POST as adminCampaignCreate } from "@/app/api/admin/campaigns/route";
import { GET as adminMember } from "@/app/api/admin/members/[id]/route";
import { GET as adminMembers } from "@/app/api/admin/members/route";
import { GET as adminMetrics } from "@/app/api/admin/metrics/route";
import { GET as adminOrders } from "@/app/api/admin/orders/route";
import { PATCH as adminProductPatch } from "@/app/api/admin/products/[id]/route";
import { GET as adminProducts, POST as adminProductCreate } from "@/app/api/admin/products/route";
import { GET as assetsGet } from "@/app/api/assets/route";
import { GET as membershipGet } from "@/app/api/membership/route";
import { POST as notifClick } from "@/app/api/notifications/[id]/click/route";
import { POST as notifRead } from "@/app/api/notifications/[id]/read/route";
import { GET as notificationsGet } from "@/app/api/notifications/route";
import { GET as ordersGet, POST as ordersPost } from "@/app/api/orders/route";
import { GET as pointsGet } from "@/app/api/points/route";
import { GET as productsGet } from "@/app/api/products/route";
import { GET as recsGet } from "@/app/api/recommendations/route";
import { POST as claimRoute } from "@/app/api/tasks/[taskId]/claim/route";
import { POST as completeRoute } from "@/app/api/tasks/[taskId]/complete/route";
import { GET as tasksGet } from "@/app/api/tasks/route";
import { createSession } from "@/lib/auth/session";
import { closeDb, getDb } from "@/lib/db";
import { DAY_MS } from "@/lib/time";
import { createCampaign, sendCampaign } from "@/lib/services/campaigns";
import { placeOrder } from "@/lib/services/shop";
import { count, createAdmin, createPlayer, ctx, json, key, makeReq, productIdBySku, userRow } from "../helpers/api";

let alice: { id: number; token: string };
let bob: { id: number; token: string };
let admin: { id: number; token: string };

beforeAll(async () => {
  closeDb();
  alice = await createPlayer({ email: "alice@example.test", points: 1000, xp: 600 });
  bob = await createPlayer({ email: "bob@example.test", points: 1000, xp: 600 });
  admin = await createAdmin();
});

const playerGets = [
  ["/api/tasks", tasksGet],
  ["/api/products", productsGet],
  ["/api/orders", ordersGet],
  ["/api/points", pointsGet],
  ["/api/assets", assetsGet],
  ["/api/membership", membershipGet],
  ["/api/recommendations", recsGet],
  ["/api/notifications", notificationsGet],
] as const;

const adminGets = [
  ["/api/admin/metrics", adminMetrics],
  ["/api/admin/members", adminMembers],
  ["/api/admin/orders", adminOrders],
  ["/api/admin/assets", adminAssets],
  ["/api/admin/products", adminProducts],
  ["/api/admin/campaigns", adminCampaigns],
] as const;

describe("未登入 → 401", () => {
  it.each([...playerGets, ...adminGets])("GET %s", async (url, handler) => {
    const res = await handler(makeReq("GET", url), ctx());
    expect(res.status).toBe(401);
    expect((await json(res)).error?.code).toBe("UNAUTHORIZED");
  });

  it("過期 session 視同未登入", async () => {
    const { token } = createSession(getDb(), alice.id, new Date(Date.now() - 8 * DAY_MS));
    expect((await tasksGet(makeReq("GET", "/api/tasks", { token }), ctx())).status).toBe(401);
  });
});

describe("角色權限由伺服器判定", () => {
  it.each(adminGets)("PLAYER 直接呼叫 %s → 403", async (url, handler) => {
    const res = await handler(makeReq("GET", url, { token: alice.token }), ctx());
    expect(res.status).toBe(403);
  });

  it("PLAYER 不能呼叫管理寫入 API（商品、活動、會員詳情）", async () => {
    const product = await adminProductCreate(
      makeReq("POST", "/api/admin/products", {
        token: alice.token,
        body: {
          sku: "HACK-001", title: "x", description: "x", category: "BADGE", rarity: "RARE", imagePath: "/items/adventurer-badge.svg",
          priceType: "POINTS", priceAmount: 1, stock: 999, minLevel: "BRONZE", vipOnly: false, active: true,
        },
      }),
      ctx(),
    );
    expect(product.status).toBe(403);
    const patch = await adminProductPatch(
      makeReq("PATCH", "/api/admin/products/1", { token: alice.token, body: { priceAmount: 1 } }),
      ctx({ id: "1" }),
    );
    expect(patch.status).toBe(403);
    const camp = await adminCampaignCreate(
      makeReq("POST", "/api/admin/campaigns", {
        token: alice.token,
        body: { title: "x", message: "x", segment: "ALL", couponEnabled: true, expiresAt: new Date(Date.now() + DAY_MS).toISOString() },
      }),
      ctx(),
    );
    expect(camp.status).toBe(403);
    expect((await sendCampaignRoute(makeReq("POST", "/api/admin/campaigns/1/send", { token: alice.token }), ctx({ id: "1" }))).status).toBe(403);
    expect((await adminMember(makeReq("GET", `/api/admin/members/${bob.id}`, { token: alice.token }), ctx({ id: String(bob.id) }))).status).toBe(403);
    expect(count("SELECT COUNT(*) FROM products WHERE sku = 'HACK-001'")).toBe(0);
    expect(count("SELECT price_amount FROM products WHERE id = 1")).not.toBe(1);
  });

  it("ADMIN 不能使用玩家功能（領任務、下單）", async () => {
    expect((await tasksGet(makeReq("GET", "/api/tasks", { token: admin.token }), ctx())).status).toBe(403);
    const order = await ordersPost(
      makeReq("POST", "/api/orders", { token: admin.token, body: { kind: "VIP", idempotencyKey: key() } }),
      ctx(),
    );
    expect(order.status).toBe(403);
  });

  it("ADMIN 可查詢 CRM 資料", async () => {
    const metrics = await json<{ totalMembers: number }>(await adminMetrics(makeReq("GET", "/api/admin/metrics", { token: admin.token }), ctx()));
    expect(metrics.status).toBe(200);
    expect(metrics.data.totalMembers).toBe(2); // 不含管理員
    const detail = await adminMember(makeReq("GET", `/api/admin/members/${alice.id}`, { token: admin.token }), ctx({ id: String(alice.id) }));
    expect(detail.status).toBe(200);
    expect((await adminMember(makeReq("GET", `/api/admin/members/${admin.id}`, { token: admin.token }), ctx({ id: String(admin.id) }))).status).toBe(404);
    expect((await adminMember(makeReq("GET", "/api/admin/members/abc", { token: admin.token }), ctx({ id: "abc" }))).status).toBe(400);
  });
});

describe("只能讀取自己的資料", () => {
  it("訂單與收藏只回傳本人", async () => {
    placeOrder(alice.id, { kind: "PRODUCT", productId: productIdBySku("WPN-LEGEND-001"), idempotencyKey: key() });
    const bobOrders = await json<{ orders: { id: number }[] }>(await ordersGet(makeReq("GET", "/api/orders", { token: bob.token }), ctx()));
    expect(bobOrders.data.orders).toHaveLength(0);
    const aliceOrders = await json<{ orders: { id: number }[] }>(await ordersGet(makeReq("GET", "/api/orders", { token: alice.token }), ctx()));
    expect(aliceOrders.data.orders).toHaveLength(1);

    const bobAssets = await json<{ assets: { kind: string }[] }>(await assetsGet(makeReq("GET", "/api/assets", { token: bob.token }), ctx()));
    expect(bobAssets.data.assets.map((a) => a.kind)).toEqual(["MEMBERSHIP"]);
  });

  it("不能標記他人的通知（回 404，不洩漏存在與否）", async () => {
    const now = new Date();
    const c = createCampaign(admin.id, { title: "測試通知", message: "hi", segment: "ALL", couponEnabled: false, expiresAt: new Date(now.getTime() + DAY_MS).toISOString() }, now);
    sendCampaign(admin.id, c.id, now);
    const bobRecipient = getDb().prepare("SELECT id FROM campaign_recipients WHERE campaign_id = ? AND user_id = ?").pluck().get(c.id, bob.id) as number;
    const asAlice = await notifRead(makeReq("POST", `/api/notifications/${bobRecipient}/read`, { token: alice.token }), ctx({ id: String(bobRecipient) }));
    expect(asAlice.status).toBe(404);
    const clickAsAlice = await notifClick(makeReq("POST", `/api/notifications/${bobRecipient}/click`, { token: alice.token }), ctx({ id: String(bobRecipient) }));
    expect(clickAsAlice.status).toBe(404);
    const asBob = await json<{ readAt: string | null }>(
      await notifRead(makeReq("POST", `/api/notifications/${bobRecipient}/read`, { token: bob.token }), ctx({ id: String(bobRecipient) })),
    );
    expect(asBob.status).toBe(200);
    expect(asBob.data.readAt).not.toBeNull();
  });
});

describe("寫入保護（CSRF／Origin）與不信任前端資料", () => {
  it("跨站或缺少 Origin 的變更請求一律 403，且不加分", async () => {
    const before = userRow(bob.id).points;
    const evil = await claimRoute(makeReq("POST", "/api/tasks/DAILY_LOGIN/claim", { token: bob.token, origin: "https://evil.example" }), ctx({ taskId: "DAILY_LOGIN" }));
    expect(evil.status).toBe(403);
    const none = await claimRoute(makeReq("POST", "/api/tasks/DAILY_LOGIN/claim", { token: bob.token, origin: null }), ctx({ taskId: "DAILY_LOGIN" }));
    expect(none.status).toBe(403);
    expect(userRow(bob.id).points).toBe(before);
  });

  it("領取任務時前端夾帶的獎勵金額被忽略，只依伺服器設定入帳", async () => {
    const before = userRow(bob.id).points;
    const res = await claimRoute(
      makeReq("POST", "/api/tasks/DAILY_LOGIN/claim", { token: bob.token, body: { pointsReward: 999999, xp: 999999 } }),
      ctx({ taskId: "DAILY_LOGIN" }),
    );
    expect(res.status).toBe(200);
    expect(userRow(bob.id).points).toBe(before + 100);
  });

  it("自動判定的任務不能用 complete API 偽造完成", async () => {
    const res = await json(await completeRoute(makeReq("POST", "/api/tasks/LOGIN_STREAK_7/complete", { token: bob.token, body: {} }), ctx({ taskId: "LOGIN_STREAK_7" })));
    expect(res.status).toBe(400);
    expect(res.error?.code).toBe("AUTO_TASK");
  });

  it("下單夾帶價格、積分、付款結果、tokenId 或錯誤型別 → 400，且沒有任何寫入", async () => {
    const productId = productIdBySku("SKN-STARTRAVELER-001");
    const ordersBefore = count("SELECT COUNT(*) FROM orders");
    const pointsBefore = userRow(bob.id).points;
    const tampered = [
      { kind: "PRODUCT", productId, idempotencyKey: key(), price: 1 },
      { kind: "PRODUCT", productId, idempotencyKey: key(), paidAmount: 1 },
      { kind: "PRODUCT", productId, idempotencyKey: key(), status: "COMPLETED" },
      { kind: "PRODUCT", productId, idempotencyKey: key(), tokenId: "1" },
      { kind: "PRODUCT", productId: String(productId), idempotencyKey: key() },
      { kind: "VIP", idempotencyKey: key(), vipExpiresAt: "2099-01-01T00:00:00Z" },
      { kind: "PRODUCT", productId, idempotencyKey: "bad key!" },
    ];
    for (const body of tampered) {
      const res = await ordersPost(makeReq("POST", "/api/orders", { token: bob.token, body }), ctx());
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(count("SELECT COUNT(*) FROM orders")).toBe(ordersBefore);
    expect(userRow(bob.id).points).toBe(pointsBefore);
  });
});
