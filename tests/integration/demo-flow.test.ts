import { beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { dailyQuiz } from "@/lib/domain/challenges";
import { levelFromXp } from "@/lib/domain/levels";
import { loginWithPassword } from "@/lib/services/auth";
import { createCampaign, getCampaignStats, listNotifications, sendCampaign } from "@/lib/services/campaigns";
import { getAdminMetrics, getMemberDetail } from "@/lib/services/crm";
import { listAvailableCoupons, placeOrder } from "@/lib/services/shop";
import { claimTask, completeTask } from "@/lib/services/tasks";
import { DEMO_ADMIN_PASSWORD, DEMO_PLAYER_PASSWORD, seedDemoData } from "@/lib/seed/demo";
import { taipeiDate } from "@/lib/time";
import { key, ledgerMismatches, productIdBySku, userRow } from "../helpers/api";

/**
 * 規格第 9 節的展示情境（以服務層重現，時間固定以便重現）：
 * 400 → 今日登入 500（白銀）→ 冒險 700 → 兌換星夜騎士 200（XP 仍 700）→ NT$199 +19 → 後台營收 +199
 * → 管理員對流失風險客群發回歸券 → 另一名符合條件的會員登入後看得到優惠。
 */
const SEED_AT = new Date("2026-12-07T01:00:00.000Z"); // 台北 09:00
const at = (min: number) => new Date(SEED_AT.getTime() + min * 60_000);

let playerId = 0;
let adminId = 0;

beforeAll(async () => {
  closeDb();
  await seedDemoData(SEED_AT);
}, 120_000);

describe("上台展示流程", () => {
  it("玩家登入（demo 帳密）→ 領今日登入 → 400 升到 500、白銀", async () => {
    const login = await loginWithPassword({ email: "player@example.test", password: DEMO_PLAYER_PASSWORD }, "demo", at(1));
    playerId = login.user.id;
    expect(userRow(playerId)).toMatchObject({ points: 400, xp: 400 });
    const r = claimTask(playerId, "DAILY_LOGIN", at(2));
    expect(r).toMatchObject({ pointsAfter: 500, xpAfter: 500, levelAfter: "白銀會員", leveledUp: true });
  });

  it("完成冒險問答 → 700", () => {
    const answers = Object.fromEntries(dailyQuiz(playerId, taipeiDate(at(3))).map((q) => [q.id, q.answer]));
    expect(completeTask(playerId, "DAILY_ADVENTURE", { answers }, at(3)).passed).toBe(true);
    expect(claimTask(playerId, "DAILY_ADVENTURE", at(4)).pointsAfter).toBe(700);
  });

  it("兌換星夜騎士（500 積分）→ 剩 200 積分，XP 仍為 700，收藏 +1", () => {
    const r = placeOrder(playerId, { kind: "PRODUCT", productId: productIdBySku("SKN-STARNIGHT-001"), idempotencyKey: key("demo") }, at(5));
    expect(r.asset?.title).toBe("星夜騎士造型");
    expect(userRow(playerId)).toMatchObject({ points: 200, xp: 700 });
  });

  it("模擬購買 NT$199 → +19 積分／XP；後台營收 +199（無折扣）", () => {
    const before = getAdminMetrics(at(6)).revenueTotal;
    const r = placeOrder(playerId, { kind: "PRODUCT", productId: productIdBySku("SKN-STARTRAVELER-001"), idempotencyKey: key("demo") }, at(7));
    expect(r.order).toMatchObject({ paidAmount: 199, discountAmount: 0, pointsAwarded: 19 });
    expect(userRow(playerId)).toMatchObject({ points: 219, xp: 719 });
    expect(levelFromXp(719).code).toBe("SILVER");
    expect(getAdminMetrics(at(8)).revenueTotal).toBe(before + 199);
  });

  it("後台查詢該玩家，看得到對應訂單與收藏", async () => {
    const admin = await loginWithPassword({ email: "admin@example.test", password: DEMO_ADMIN_PASSWORD }, "demo", at(9));
    adminId = admin.user.id;
    expect(admin.user.role).toBe("ADMIN");
    const detail = getMemberDetail(playerId, at(10));
    expect(detail.orders.map((o) => o.itemTitle)).toEqual(expect.arrayContaining(["星夜騎士造型", "星際旅者造型"]));
    expect(detail.assets.map((a) => a.title)).toEqual(expect.arrayContaining(["GameLink 數位會員卡", "星夜騎士造型", "星際旅者造型"]));
    expect(detail.stats).toMatchObject({ points: 219, xp: 719, levelName: "白銀會員" });
  });

  it("對流失風險客群發回歸券；該會員登入前已在快照，登入後看得到優惠", async () => {
    const returning = getDb().prepare("SELECT id FROM users WHERE email = 'returning@example.test'").pluck().get() as number;
    const c = createCampaign(
      adminId,
      { title: "好久不見！回歸九折券", message: "回來冒險就送一次性九折券", segment: "AT_RISK", couponEnabled: true, expiresAt: at(7 * 24 * 60).toISOString() },
      at(11),
    );
    const sent = sendCampaign(adminId, c.id, at(12));
    expect(sent.totalRecipients).toBeGreaterThan(0);
    expect(getDb().prepare("SELECT 1 FROM campaign_recipients WHERE campaign_id = ? AND user_id = ?").get(c.id, returning)).toBeTruthy();

    await loginWithPassword({ email: "returning@example.test", password: DEMO_PLAYER_PASSWORD }, "demo", at(20));
    const note = listNotifications(returning, at(21)).find((n) => n.campaignId === c.id);
    expect(note?.coupon?.status).toBe("AVAILABLE");
    expect(listAvailableCoupons(returning, at(21)).map((x) => x.id)).toContain(note!.id);

    const order = placeOrder(
      returning,
      { kind: "PRODUCT", productId: productIdBySku("SKN-STARTRAVELER-001"), idempotencyKey: key("demo"), couponId: note!.id },
      at(22),
    );
    expect(order.order).toMatchObject({ paidAmount: 179, discountType: "COUPON" });
    expect(getCampaignStats(c.id).couponOrders).toBe(1);
    expect(ledgerMismatches()).toEqual([]);
  });
});
