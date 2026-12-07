import { hashPassword } from "@/lib/auth/crypto";
import { getDb, writeTx, type DB } from "@/lib/db";
import { dailyQuiz } from "@/lib/domain/challenges";
import type { Category } from "@/lib/domain/catalog";
import { AppError } from "@/lib/errors";
import { addDays, taipeiDate, taipeiDayStart } from "@/lib/time";
import { createPlayerRecord } from "@/lib/services/auth";
import { createCampaign, markNotification, sendCampaign } from "@/lib/services/campaigns";
import { listAvailableCoupons, placeOrder } from "@/lib/services/shop";
import { claimTask, completeTask } from "@/lib/services/tasks";
import { recordDailyActivity } from "@/lib/services/users";

/**
 * Demo 資料：以「相對於 seed 當天」的日期，按時間順序重播每位虛構玩家的歷史，
 * 全部透過正式的 service（註冊、登入、領任務、下單、發送活動）產生，
 * 因此積分帳本、訂單、庫存、資產與分群彼此一致，沒有任何硬編 KPI。
 */

export const DEMO_PLAYER_PASSWORD = "GameLinkDemo123!";
export const DEMO_ADMIN_PASSWORD = "GameLinkAdmin123!";
export const DEMO_DOMAIN = "example.test";

type Buy = { sku: string; day: number; coupon?: boolean };

interface Profile {
  email: string;
  name: string;
  reg: number;
  last: number;
  days: number;
  adv: number;
  advanced?: boolean;
  pref?: Category;
  buys?: Buy[];
  /** 強制包含的登入日（幾天前） */
  force?: number[];
  /** 指定登入日（覆寫隨機挑選） */
  exact?: number[];
  /** 指定領取每日登入的日子（預設＝所有登入日） */
  claimDays?: number[];
}

const VIP = "VIP";

export const DEMO_PROFILES: Profile[] = [
  // ── 主要 demo 玩家：起始 400 積分 / 400 XP（4 次每日登入），青銅、沒有商城收藏，今天尚未登入
  { email: "player@example.test", name: "星辰旅人", reg: 6, last: 1, days: 5, adv: 0, pref: "CHARACTER_SKIN", exact: [6, 5, 4, 2, 1], claimDays: [5, 4, 2, 1] },
  // ── 流失風險 demo：最近一次登入 20 天前（用來驗證回歸券）
  { email: "returning@example.test", name: "回歸玩家阿杰", reg: 40, last: 20, days: 6, adv: 1, pref: "CHARACTER_SKIN", buys: [{ sku: "WPN-LEGEND-001", day: 30 }], force: [30] },
  // ── 高價值 / VIP / 鑽石
  { email: "player01@example.test", name: "星砂旅人", reg: 50, last: 0, days: 40, adv: 15, advanced: true, pref: "CHARACTER_SKIN", buys: [{ sku: "SKN-STARTRAVELER-001", day: 44 }, { sku: "SKN-STARNIGHT-001", day: 38 }, { sku: VIP, day: 33 }, { sku: "WPN-PHANTOM-001", day: 30 }, { sku: "BDG-GOLDDRAGON-001", day: 20 }, { sku: "BDG-DIAMOND-GENESIS-001", day: 12 }, { sku: VIP, day: 3 }] },
  { email: "player02@example.test", name: "雷霆咖啡", reg: 45, last: 1, days: 30, adv: 10, advanced: true, pref: "WEAPON_SKIN", buys: [{ sku: "WPN-LEGEND-001", day: 40 }, { sku: VIP, day: 25 }, { sku: "WPN-PHANTOM-001", day: 24 }, { sku: "SKN-STARTRAVELER-001", day: 6 }, { sku: "BDG-DIAMOND-GENESIS-001", day: 4 }] },
  { email: "player03@example.test", name: "月影劍士", reg: 38, last: 0, days: 28, adv: 12, advanced: true, pref: "WEAPON_SKIN", buys: [{ sku: "WPN-LEGEND-001", day: 33 }, { sku: "WPN-PHANTOM-001", day: 28 }, { sku: VIP, day: 14 }, { sku: "BDG-GOLDDRAGON-001", day: 9 }, { sku: "BDG-DIAMOND-GENESIS-001", day: 2 }] },
  { email: "player04@example.test", name: "晨曦法師", reg: 34, last: 0, days: 25, adv: 8, pref: "BADGE", buys: [{ sku: VIP, day: 20 }, { sku: "SKN-STARTRAVELER-001", day: 19 }, { sku: "WPN-PHANTOM-001", day: 15 }, { sku: "BDG-GOLDDRAGON-001", day: 6 }, { sku: "BDG-DIAMOND-GENESIS-001", day: 0 }] },
  // ── 核心活躍（白銀／黃金）
  { email: "player05@example.test", name: "破曉獵人", reg: 30, last: 0, days: 14, adv: 4, advanced: true, pref: "CHARACTER_SKIN", force: [9, 5], buys: [{ sku: "SKN-STARNIGHT-001", day: 10 }, { sku: "SKN-STARTRAVELER-001", day: 5, coupon: true }] },
  { email: "player06@example.test", name: "蒼藍騎士", reg: 28, last: 1, days: 12, adv: 3, pref: "CHARACTER_SKIN", buys: [{ sku: "SKN-STARNIGHT-001", day: 8 }] },
  { email: "player07@example.test", name: "幻光少女", reg: 26, last: 0, days: 10, adv: 2, advanced: true, pref: "BADGE", force: [9, 3], buys: [{ sku: "WPN-LEGEND-001", day: 15 }, { sku: "SKN-STARTRAVELER-001", day: 3, coupon: true }] },
  { email: "player08@example.test", name: "疾風弓手", reg: 24, last: 2, days: 9, adv: 2, pref: "WEAPON_SKIN", force: [9, 4], buys: [{ sku: "WPN-LEGEND-001", day: 12 }, { sku: "WPN-PHANTOM-001", day: 4, coupon: true }, { sku: "SKN-STARTRAVELER-001", day: 2 }] },
  { email: "player09@example.test", name: "赤焰魔導", reg: 22, last: 0, days: 11, adv: 3, advanced: true, buys: [{ sku: "WPN-LEGEND-001", day: 10 }, { sku: VIP, day: 6 }, { sku: "WPN-PHANTOM-001", day: 5 }] },
  { email: "player10@example.test", name: "銀河漫遊", reg: 20, last: 1, days: 8, adv: 1, pref: "CHARACTER_SKIN", buys: [{ sku: "SKN-STARTRAVELER-001", day: 7 }] },
  { email: "player11@example.test", name: "黑曜守衛", reg: 18, last: 3, days: 7, adv: 2, advanced: true, pref: "BADGE" },
  { email: "player12@example.test", name: "霜雪精靈", reg: 16, last: 0, days: 9, adv: 2, pref: "CHARACTER_SKIN", buys: [{ sku: "SKN-STARNIGHT-001", day: 3 }] },
  // ── 新會員（註冊未滿 7 天）
  { email: "player13@example.test", name: "雲端吟遊", reg: 5, last: 0, days: 5, adv: 2, pref: "CHARACTER_SKIN", buys: [{ sku: "SKN-STARTRAVELER-001", day: 1 }] },
  { email: "player14@example.test", name: "鐵壁坦克", reg: 4, last: 1, days: 3, adv: 0, pref: "WEAPON_SKIN" },
  { email: "player15@example.test", name: "流星刺客", reg: 3, last: 0, days: 3, adv: 1, pref: "WEAPON_SKIN", buys: [{ sku: "WPN-LEGEND-001", day: 0 }] },
  { email: "player16@example.test", name: "幽谷牧者", reg: 2, last: 2, days: 1, adv: 0 },
  { email: "player17@example.test", name: "極光召喚", reg: 1, last: 0, days: 2, adv: 1, pref: "BADGE" },
  // ── 流失風險（最近登入 ≥ 14 天）
  { email: "player18@example.test", name: "琥珀鍊金", reg: 55, last: 20, days: 12, adv: 3, advanced: true, buys: [{ sku: "WPN-LEGEND-001", day: 40 }, { sku: "SKN-STARTRAVELER-001", day: 30 }] },
  { email: "player19@example.test", name: "翡翠德魯", reg: 48, last: 16, days: 15, adv: 5, buys: [{ sku: VIP, day: 45 }, { sku: "SKN-STARNIGHT-001", day: 25 }] },
  { email: "player20@example.test", name: "黃昏槍手", reg: 42, last: 28, days: 6, adv: 1 },
  { email: "player21@example.test", name: "白夜劍聖", reg: 40, last: 15, days: 10, adv: 2, buys: [{ sku: "WPN-LEGEND-001", day: 30 }] },
  { email: "player22@example.test", name: "深海潛行", reg: 35, last: 18, days: 10, adv: 3, buys: [{ sku: "SKN-STARTRAVELER-001", day: 25 }, { sku: VIP, day: 23 }, { sku: "WPN-PHANTOM-001", day: 22 }] },
  { email: "player23@example.test", name: "天穹之翼", reg: 30, last: 21, days: 5, adv: 0 },
  // ── 偶爾上線（近 7 日未登入，但未達流失風險）
  { email: "player24@example.test", name: "火花工匠", reg: 33, last: 9, days: 6, adv: 1, buys: [{ sku: "WPN-LEGEND-001", day: 20 }] },
  { email: "player25@example.test", name: "迷霧偵探", reg: 27, last: 8, days: 5, adv: 1 },
  { email: "player26@example.test", name: "星塵歌姬", reg: 25, last: 10, days: 7, adv: 2, pref: "CHARACTER_SKIN", buys: [{ sku: "SKN-STARTRAVELER-001", day: 12 }] },
  { email: "player27@example.test", name: "曙光聖騎", reg: 21, last: 11, days: 4, adv: 0 },
  { email: "player28@example.test", name: "夜行者小安", reg: 12, last: 6, days: 5, adv: 1, pref: "BADGE" },
];

/** 種子固定的亂數（mulberry32），確保每次 seed 結構相同 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickActiveDays(p: Profile, index: number): Set<number> {
  if (p.exact) return new Set(p.exact);
  const rand = rng(1000 + index * 97);
  const required = new Set<number>([p.reg, p.last, ...(p.force ?? []), ...(p.buys ?? []).map((b) => b.day)]);
  const pool: number[] = [];
  for (let d = p.reg - 1; d > p.last; d -= 1) if (!required.has(d)) pool.push(d);
  // Fisher–Yates
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const need = Math.max(0, p.days - required.size);
  return new Set([...required, ...pool.slice(0, need)]);
}

export interface SeedSummary {
  skipped: boolean;
  players: number;
  orders: number;
  revenue: number;
  assets: number;
  campaigns: number;
  notes: string[];
}

export function hasDemoData(db: DB = getDb()): boolean {
  return Boolean(db.prepare("SELECT 1 FROM users WHERE email IN ('admin@example.test', 'player@example.test')").get());
}

/**
 * 建立 demo 資料。已存在 demo 帳號時直接略過（不覆蓋現有資料）。
 * now：seed 當下時間（測試可注入）。
 */
export async function seedDemoData(now: Date = new Date()): Promise<SeedSummary> {
  const db = getDb();
  if (hasDemoData(db)) {
    return { skipped: true, players: 0, orders: 0, revenue: 0, assets: 0, campaigns: 0, notes: ["已有 demo 資料，未做任何變更"] };
  }
  const notes: string[] = [];
  const [playerHash, adminHash] = await Promise.all([hashPassword(DEMO_PLAYER_PASSWORD), hashPassword(DEMO_ADMIN_PASSWORD)]);
  const today = taipeiDate(now);
  const maxDays = Math.max(...DEMO_PROFILES.map((p) => p.reg)) + 5;

  /** 某玩家在「幾天前」的登入時間：台北 19:00–22:00；今天則不晚於現在。超出當天或未來則回傳 null。 */
  const at = (daysAgo: number, idx: number, plusMin = 0): Date | null => {
    const start = taipeiDayStart(addDays(today, -daysAgo)).getTime();
    let t = start + (19 * 60 + ((idx * 23) % 180)) * 60_000;
    if (daysAgo === 0) t = Math.min(t, now.getTime() - (DEMO_PROFILES.length - idx + 2) * 60_000);
    t += plusMin * 60_000;
    if (t <= start || t > now.getTime()) return null;
    return new Date(t);
  };
  /** 行銷活動送出時間：當天台北 23:30（所有玩家行為之後） */
  const campaignAt = (daysAgo: number) => new Date(taipeiDayStart(addDays(today, -daysAgo)).getTime() + 23.5 * 3_600_000);

  const tryRun = (label: string, fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      if (e instanceof AppError) notes.push(`略過 ${label}：${e.message}`);
      else throw e;
    }
  };

  writeTx(db, () => {
    // 參考商品的建立時間調整到模擬起點之前（僅限尚無交易的商品）
    const origin = taipeiDayStart(addDays(today, -maxDays)).toISOString();
    db.prepare("UPDATE products SET created_at = ?, updated_at = ? WHERE id NOT IN (SELECT DISTINCT product_id FROM orders WHERE product_id IS NOT NULL)").run(origin, origin);

    const adminId = Number(
      db
        .prepare(
          "INSERT INTO users (email, password_hash, display_name, role, created_at, last_login_at, points, xp) VALUES (?, ?, ?, 'ADMIN', ?, NULL, 0, 0)",
        )
        .run("admin@example.test", adminHash, "營運管理員", origin).lastInsertRowid,
    );

    const ids = new Map<number, number>();
    const activeDays = DEMO_PROFILES.map((p, i) => pickActiveDays(p, i));
    const advDone = DEMO_PROFILES.map(() => 0);
    const advancedDone = DEMO_PROFILES.map(() => false);
    const pendingReads = new Map<number, number[]>(); // userId -> recipientIds 待讀
    const rand = rng(424242);

    for (let d = maxDays; d >= 0; d -= 1) {
      DEMO_PROFILES.forEach((p, idx) => {
        // 1) 註冊
        if (d === p.reg) {
          const t = at(d, idx, -30);
          if (!t) return;
          ids.set(idx, createPlayerRecord(db, { email: p.email, passwordHash: playerHash, displayName: p.name, preferenceCategory: p.pref ?? null }, t));
        }
        const userId = ids.get(idx);
        if (!userId || !activeDays[idx].has(d) || d > p.reg || d < p.last) return;
        const t = at(d, idx);
        if (!t) return;

        // 2) 當日有效登入
        recordDailyActivity(db, userId, t);
        db.prepare("UPDATE users SET last_login_at = ? WHERE id = ? AND (last_login_at IS NULL OR last_login_at < ?)").run(t.toISOString(), userId, t.toISOString());

        // 3) 閱讀 / 點擊通知
        const unread = pendingReads.get(userId);
        if (unread?.length) {
          for (const rid of unread) {
            const roll = rand();
            if (roll < 0.75) tryRun(`通知已讀 ${p.name}`, () => markNotification(userId, rid, roll < 0.35 ? "click" : "read", t));
          }
          pendingReads.delete(userId);
        }

        // 4) 每日登入任務
        if (!p.claimDays || p.claimDays.includes(d)) {
          tryRun(`每日登入 ${p.name}`, () => claimTask(userId, "DAILY_LOGIN", t));
        }
        // 4b) 連續 7 天登入（達成時才會成功；與每日登入同一時間，維持帳本時間順序）
        try {
          claimTask(userId, "LOGIN_STREAK_7", t);
        } catch (e) {
          if (!(e instanceof AppError)) throw e;
        }

        // 5) 每日冒險（三題全對）
        const remainingActive = [...activeDays[idx]].filter((x) => x <= d && x >= p.last).length;
        if (advDone[idx] < p.adv && (rand() < 0.55 || p.adv - advDone[idx] >= remainingActive)) {
          const t2 = new Date(t.getTime() + 5 * 60_000);
          if (t2.getTime() <= now.getTime()) {
            const date = taipeiDate(t2);
            const answers = Object.fromEntries(dailyQuiz(userId, date).map((q) => [q.id, q.answer]));
            tryRun(`冒險 ${p.name}`, () => {
              completeTask(userId, "DAILY_ADVENTURE", { answers }, t2);
              claimTask(userId, "DAILY_ADVENTURE", t2);
            });
            advDone[idx] += 1;
          }
        }

        // 6) 進階挑戰（第三個登入日左右）
        if (p.advanced && !advancedDone[idx] && p.reg - d >= 2) {
          const t3 = new Date(t.getTime() + 8 * 60_000);
          if (t3.getTime() <= now.getTime()) {
            tryRun(`進階挑戰 ${p.name}`, () => {
              completeTask(userId, "ADVANCED_CHALLENGE", { path: ["CAVE", "TORCH", "EAST"] }, t3);
              claimTask(userId, "ADVANCED_CHALLENGE", t3);
            });
            advancedDone[idx] = true;
          }
        }

        // 7) 消費
        for (const b of (p.buys ?? []).filter((x) => x.day === d)) {
          const t4 = new Date(t.getTime() + 12 * 60_000);
          if (t4.getTime() > now.getTime()) continue;
          const key = `seed-${idx}-${b.sku}-${d}`;
          if (b.sku === VIP) {
            tryRun(`VIP ${p.name}`, () => placeOrder(userId, { kind: "VIP", idempotencyKey: key }, t4));
            continue;
          }
          const product = db.prepare("SELECT id FROM products WHERE sku = ?").get(b.sku) as { id: number } | undefined;
          if (!product) continue;
          let couponId: number | null = null;
          if (b.coupon) {
            const coupon = listAvailableCoupons(userId, t4)[0];
            if (coupon) {
              couponId = coupon.id;
              tryRun(`點擊通知 ${p.name}`, () => markNotification(userId, coupon.id, "click", t4));
            } else notes.push(`${p.name} 沒有可用優惠券，改以原價購買`);
          }
          tryRun(`購買 ${b.sku} ${p.name}`, () =>
            placeOrder(userId, { kind: "PRODUCT", productId: product.id, idempotencyKey: key, couponId }, t4),
          );
        }
      });

      // 8) 行銷活動（當天所有玩家行為之後）
      if (d === 8) {
        const t = campaignAt(8);
        const c = createCampaign(
          adminId,
          {
            title: "活躍玩家限定｜NT$ 商品九折券",
            message: "感謝你這週的冒險！附上一張一次性九折券，可用於任一 NT$ 商品（VIP 已享 9 折，不可疊加）。",
            segment: "ACTIVE",
            couponEnabled: true,
            expiresAt: new Date(now.getTime() + 10 * 86_400_000).toISOString(),
          },
          t,
        );
        sendCampaign(adminId, c.id, t);
        for (const r of db.prepare("SELECT id, user_id FROM campaign_recipients WHERE campaign_id = ?").all(c.id) as { id: number; user_id: number }[]) {
          pendingReads.set(r.user_id, [...(pendingReads.get(r.user_id) ?? []), r.id]);
        }
      }
      if (d === 3) {
        const t = campaignAt(3);
        const c = createCampaign(
          adminId,
          {
            title: "新會員歡迎禮：完成第一場冒險",
            message: "歡迎加入 GameLink！到「任務挑戰」完成每日冒險問答，就能獲得 200 積分與 200 XP。",
            segment: "NEW",
            couponEnabled: false,
            expiresAt: new Date(now.getTime() + 14 * 86_400_000).toISOString(),
          },
          t,
        );
        sendCampaign(adminId, c.id, t);
      }
    }

    // 草稿活動：示範「預覽受眾人數」
    createCampaign(
      adminId,
      {
        title: "高價值會員 VIP 續訂提醒",
        message: "你的支持讓 GameLink 更好！VIP 續訂可繼續享有 NT$ 商品 9 折。",
        segment: "HIGH_VALUE",
        couponEnabled: false,
        expiresAt: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
      },
      new Date(now.getTime() - 60 * 60_000),
    );
  });

  const count = (sql: string) => db.prepare(sql).pluck().get() as number;
  return {
    skipped: false,
    players: count("SELECT COUNT(*) FROM users WHERE role = 'PLAYER'"),
    orders: count("SELECT COUNT(*) FROM orders"),
    revenue: count("SELECT COALESCE(SUM(paid_amount), 0) FROM orders WHERE status = 'COMPLETED' AND price_type = 'TWD'"),
    assets: count("SELECT COUNT(*) FROM assets"),
    campaigns: count("SELECT COUNT(*) FROM campaigns"),
    notes,
  };
}
