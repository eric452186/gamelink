import { beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { levelFromXp } from "@/lib/domain/levels";
import { getAdminMetrics } from "@/lib/services/crm";
import { getTaskBoard } from "@/lib/services/tasks";
import { seedDemoData, type SeedSummary } from "@/lib/seed/demo";
import { taipeiDate } from "@/lib/time";
import { count, ledgerMismatches } from "../helpers/api";

const NOW = new Date("2026-12-07T04:00:00.000Z"); // 台北 12:00
let summary: SeedSummary;

beforeAll(async () => {
  closeDb(); // 記憶體資料庫，不碰 data/gamelink.sqlite
  summary = await seedDemoData(NOW);
}, 120_000);

describe("demo seed（以 seed 當天為基準的相對日期）", () => {
  it("建立約 30 名虛構玩家與一名管理員，全部使用 example.test 網域", () => {
    expect(summary.skipped).toBe(false);
    expect(summary.players).toBe(30);
    expect(summary.notes).toEqual([]); // 沒有因規則不成立而略過的行為
    expect(count("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'")).toBe(1);
    expect(count("SELECT COUNT(*) FROM users WHERE email NOT LIKE '%@example.test'")).toBe(0);
    expect(count("SELECT COUNT(*) FROM users WHERE password_hash NOT LIKE '$2%'")).toBe(0);
  });

  it("帳本、訂單、庫存、收藏互相一致（沒有硬編 KPI）", () => {
    expect(ledgerMismatches()).toEqual([]);
    expect(
      count(
        `SELECT COUNT(*) FROM products p WHERE p.stock_remaining <>
           p.initial_supply - (SELECT COUNT(*) FROM orders o WHERE o.product_id = p.id AND o.status = 'COMPLETED')`,
      ),
    ).toBe(0);
    expect(
      count("SELECT COUNT(*) FROM orders o WHERE o.kind = 'PRODUCT' AND NOT EXISTS (SELECT 1 FROM assets a WHERE a.source_order_id = o.id)"),
    ).toBe(0);
    // 每筆帳本的前後餘額連續（依寫入順序），且時間戳不倒退
    const rows = getDb().prepare("SELECT user_id, delta, balance_after, created_at FROM points_ledger ORDER BY user_id, id").all() as {
      user_id: number;
      delta: number;
      balance_after: number;
      created_at: string;
    }[];
    const running = new Map<number, number>();
    const lastAt = new Map<number, string>();
    for (const r of rows) {
      const next = (running.get(r.user_id) ?? 0) + r.delta;
      expect(r.balance_after).toBe(next);
      expect(r.created_at >= (lastAt.get(r.user_id) ?? "")).toBe(true);
      running.set(r.user_id, next);
      lastAt.set(r.user_id, r.created_at);
    }
    expect(getDb().pragma("foreign_key_check")).toEqual([]);
    expect(getDb().pragma("integrity_check", { simple: true })).toBe("ok");
  });

  it("會員分散在各等級、有 VIP、近 7 天每天都有模擬營收與活躍", () => {
    const xps = getDb().prepare("SELECT xp FROM users WHERE role = 'PLAYER'").pluck().all() as number[];
    const levels = new Set(xps.map((x) => levelFromXp(x).code));
    expect([...levels].sort()).toEqual(["BRONZE", "DIAMOND", "GOLD", "SILVER"]);
    const m = getAdminMetrics(NOW);
    expect(m.vipActive).toBeGreaterThan(0);
    expect(m.revenueTotal).toBe(summary.revenue);
    expect(m.revenue7d.every((d) => d.amount > 0)).toBe(true);
    expect(m.dau7d.every((d) => d.count > 0)).toBe(true);
    expect(m.segments.every((s) => s.count > 0)).toBe(true);
  });

  it("主要 demo 玩家：400 積分／400 XP、青銅、沒有商城收藏、今天尚未登入", () => {
    const u = getDb().prepare("SELECT id, points, xp FROM users WHERE email = 'player@example.test'").get() as { id: number; points: number; xp: number };
    expect(u).toMatchObject({ points: 400, xp: 400 });
    expect(levelFromXp(u.xp).code).toBe("BRONZE");
    expect(getDb().prepare("SELECT kind FROM assets WHERE user_id = ?").pluck().all(u.id)).toEqual(["MEMBERSHIP"]);
    expect(count("SELECT COUNT(*) FROM daily_activity WHERE user_id = ? AND local_date = ?", u.id, taipeiDate(NOW))).toBe(0);
    expect(getTaskBoard(u.id, NOW).tasks.find((t) => t.code === "DAILY_LOGIN")!.status).toBe("NEEDS_ACTION");
  });

  it("回歸玩家 demo 帳號屬於流失風險客群", () => {
    const m = getAdminMetrics(NOW);
    expect(m.segments.find((s) => s.segment === "AT_RISK")!.count).toBeGreaterThan(0);
    const last = getDb().prepare("SELECT last_login_at FROM users WHERE email = 'returning@example.test'").pluck().get() as string;
    expect(NOW.getTime() - Date.parse(last)).toBeGreaterThanOrEqual(14 * 86_400_000);
  });

  it("重複執行 seed 不覆蓋、不重複建立資料", async () => {
    const before = {
      users: count("SELECT COUNT(*) FROM users"),
      orders: count("SELECT COUNT(*) FROM orders"),
      ledger: count("SELECT COUNT(*) FROM points_ledger"),
    };
    const again = await seedDemoData(NOW);
    expect(again.skipped).toBe(true);
    expect({
      users: count("SELECT COUNT(*) FROM users"),
      orders: count("SELECT COUNT(*) FROM orders"),
      ledger: count("SELECT COUNT(*) FROM points_ledger"),
    }).toEqual(before);
  });
});
