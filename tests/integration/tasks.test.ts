import { beforeAll, describe, expect, it } from "vitest";
import { POST as claimRoute } from "@/app/api/tasks/[taskId]/claim/route";
import { POST as completeRoute } from "@/app/api/tasks/[taskId]/complete/route";
import { GET as tasksGet } from "@/app/api/tasks/route";
import { closeDb, getDb } from "@/lib/db";
import { dailyQuiz } from "@/lib/domain/challenges";
import { AppError } from "@/lib/errors";
import { placeOrder } from "@/lib/services/shop";
import { claimTask, completeTask, getTaskBoard, type TaskView } from "@/lib/services/tasks";
import { recordDailyActivity } from "@/lib/services/users";
import { DAY_MS, taipeiDate } from "@/lib/time";
import { count, createPlayer, ctx, json, key, ledgerMismatches, makeReq, productIdBySku, userRow } from "../helpers/api";

/** 台北 2026-12-07 10:00 */
const T0 = new Date("2026-12-07T02:00:00.000Z");
const plus = (ms: number, base = T0) => new Date(base.getTime() + ms);

function statusOf(userId: number, code: string, now: Date): TaskView["status"] {
  return getTaskBoard(userId, now).tasks.find((t) => t.code === code)!.status;
}

function expectAppError(fn: () => unknown, status: number, code: string) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).status).toBe(status);
    expect((e as AppError).code).toBe(code);
    return;
  }
  throw new Error(`預期 ${status} ${code}，但沒有拋出錯誤`);
}

const rightAnswers = (userId: number, now: Date) =>
  Object.fromEntries(dailyQuiz(userId, taipeiDate(now)).map((q) => [q.id, q.answer]));

beforeAll(() => {
  closeDb();
});

describe("每日登入任務", () => {
  it("註冊當天即視為有效登入，可領一次；重複領取 409 且不再加分", async () => {
    const p = await createPlayer({ now: T0 });
    expect(statusOf(p.id, "DAILY_LOGIN", T0)).toBe("CLAIMABLE");
    const r = claimTask(p.id, "DAILY_LOGIN", T0);
    expect(r).toMatchObject({ pointsAwarded: 100, xpAwarded: 100, pointsAfter: 100, xpAfter: 100, periodKey: "2026-12-07" });
    expectAppError(() => claimTask(p.id, "DAILY_LOGIN", plus(60_000)), 409, "ALREADY_CLAIMED");
    expect(userRow(p.id)).toMatchObject({ points: 100, xp: 100 });
    expect(statusOf(p.id, "DAILY_LOGIN", T0)).toBe("CLAIMED");
    expect(count("SELECT COUNT(*) FROM points_ledger WHERE user_id = ?", p.id)).toBe(1);
  });

  it("跨台北日期才可再領；隔天未登入不可領", async () => {
    const p = await createPlayer({ now: T0 });
    claimTask(p.id, "DAILY_LOGIN", T0);
    const lateSameDay = new Date("2026-12-07T15:59:00.000Z"); // 台北 23:59
    expectAppError(() => claimTask(p.id, "DAILY_LOGIN", lateSameDay), 409, "ALREADY_CLAIMED");

    const nextDay = new Date("2026-12-07T16:00:00.000Z"); // 台北 12/08 00:00
    expect(statusOf(p.id, "DAILY_LOGIN", nextDay)).toBe("NEEDS_ACTION");
    expectAppError(() => claimTask(p.id, "DAILY_LOGIN", nextDay), 409, "TASK_NOT_COMPLETED");

    recordDailyActivity(getDb(), p.id, nextDay);
    const r2 = claimTask(p.id, "DAILY_LOGIN", nextDay);
    expect(r2.periodKey).toBe("2026-12-08");
    expect(userRow(p.id).points).toBe(200);
  });

  it("400 XP 玩家領今日登入 → 500 積分、白銀會員", async () => {
    const p = await createPlayer({ now: T0, points: 400, xp: 400 });
    const r = claimTask(p.id, "DAILY_LOGIN", T0);
    expect(r).toMatchObject({ pointsAfter: 500, xpAfter: 500, leveledUp: true, levelBefore: "青銅會員", levelAfter: "白銀會員" });
  });

  it("XP 不因積分兌換而降低", async () => {
    const p = await createPlayer({ now: T0, points: 500, xp: 500 });
    placeOrder(p.id, { kind: "PRODUCT", productId: productIdBySku("WPN-LEGEND-001"), idempotencyKey: key() }, T0);
    expect(userRow(p.id)).toMatchObject({ points: 200, xp: 500 });
  });

  it("並行領取（同時兩個請求）只成功一次", async () => {
    const p = await createPlayer();
    const reqs = [0, 1, 2].map(() =>
      claimRoute(makeReq("POST", "/api/tasks/DAILY_LOGIN/claim", { token: p.token }), ctx({ taskId: "DAILY_LOGIN" })),
    );
    const statuses = (await Promise.all(reqs)).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    expect(userRow(p.id).points).toBe(100);
    expect(count("SELECT COUNT(*) FROM task_claims WHERE user_id = ?", p.id)).toBe(1);
  });
});

describe("每日冒險（三題問答）", () => {
  it("答錯不算完成、不能領；全對後可領 +200，且每天只能領一次", async () => {
    const p = await createPlayer({ now: T0 });
    const answers = rightAnswers(p.id, T0);
    const wrong = { ...answers, [Object.keys(answers)[0]]: "z" };
    expect(completeTask(p.id, "DAILY_ADVENTURE", { answers: wrong }, T0)).toMatchObject({ passed: false, correct: 2, total: 3 });
    expectAppError(() => claimTask(p.id, "DAILY_ADVENTURE", T0), 409, "TASK_NOT_COMPLETED");

    expect(completeTask(p.id, "DAILY_ADVENTURE", { answers }, T0)).toMatchObject({ passed: true, alreadyCompleted: false });
    expect(completeTask(p.id, "DAILY_ADVENTURE", { answers }, T0)).toMatchObject({ passed: true, alreadyCompleted: true });
    expect(claimTask(p.id, "DAILY_ADVENTURE", T0)).toMatchObject({ pointsAwarded: 200, xpAwarded: 200 });
    expectAppError(() => claimTask(p.id, "DAILY_ADVENTURE", T0), 409, "ALREADY_CLAIMED");

    // 隔天需要重新完成冒險
    const tomorrow = plus(DAY_MS);
    recordDailyActivity(getDb(), p.id, tomorrow);
    expectAppError(() => claimTask(p.id, "DAILY_ADVENTURE", tomorrow), 409, "TASK_NOT_COMPLETED");
  });

  it("API：題目不含答案；答案格式錯誤 400", async () => {
    const p = await createPlayer();
    const board = await json<{ quiz: Record<string, unknown>[] }>(await tasksGet(makeReq("GET", "/api/tasks", { token: p.token }), ctx()));
    expect(board.status).toBe(200);
    expect(board.data.quiz).toHaveLength(3);
    for (const q of board.data.quiz) expect(q).not.toHaveProperty("answer");
    const bad = await completeRoute(
      makeReq("POST", "/api/tasks/DAILY_ADVENTURE/complete", { token: p.token, body: { answers: "all-correct" } }),
      ctx({ taskId: "DAILY_ADVENTURE" }),
    );
    expect(bad.status).toBe(400);
    const unknown = await completeRoute(makeReq("POST", "/api/tasks/NOPE/complete", { token: p.token, body: {} }), ctx({ taskId: "NOPE" }));
    expect(unknown.status).toBe(404);
  });
});

describe("進階挑戰（一次性）與冒險者徽章", () => {
  it("路線錯誤不能完成；正確後領 +300 並在同一交易取得徽章資格；之後不能再領", async () => {
    const p = await createPlayer({ now: T0 });
    expect(completeTask(p.id, "ADVANCED_CHALLENGE", { path: ["CAVE", "KEY", "EAST"] }, T0)).toMatchObject({ passed: false, failedAt: 1 });
    expectAppError(() => claimTask(p.id, "ADVANCED_CHALLENGE", T0), 409, "TASK_NOT_COMPLETED");

    expect(completeTask(p.id, "ADVANCED_CHALLENGE", { path: ["CAVE", "TORCH", "EAST"] }, T0).passed).toBe(true);
    const r = claimTask(p.id, "ADVANCED_CHALLENGE", T0);
    expect(r.pointsAwarded).toBe(300);
    expect(r.issuedAsset).toMatchObject({ kind: "BADGE", status: "MOCK_ISSUED", title: "冒險者徽章" });
    expect(r.issuedAsset?.mockId).toMatch(/^MOCK-BDG-\d{6}$/);

    expectAppError(() => claimTask(p.id, "ADVANCED_CHALLENGE", plus(3 * DAY_MS)), 409, "ALREADY_CLAIMED");
    expect(count("SELECT COUNT(*) FROM assets WHERE user_id = ? AND asset_key = 'BADGE:ADVENTURER'", p.id)).toBe(1);
  });
});

describe("連續登入 7 天（一次性）", () => {
  it("有連續 7 個台北日期的登入紀錄才可領 +500", async () => {
    const p = await createPlayer({ now: plus(-10 * DAY_MS) });
    for (let d = 6; d >= 0; d -= 1) recordDailyActivity(getDb(), p.id, plus(-d * DAY_MS));
    expect(statusOf(p.id, "LOGIN_STREAK_7", T0)).toBe("CLAIMABLE");
    expect(claimTask(p.id, "LOGIN_STREAK_7", T0)).toMatchObject({ pointsAwarded: 500, xpAwarded: 500, periodKey: "ONCE" });
    expectAppError(() => claimTask(p.id, "LOGIN_STREAK_7", plus(DAY_MS)), 409, "ALREADY_CLAIMED");
  });

  it("中間斷一天就不算（同一天多次登入也只算一天）", async () => {
    const p = await createPlayer({ now: plus(-20 * DAY_MS) });
    for (const d of [7, 6, 5, 3, 2, 1, 0]) {
      recordDailyActivity(getDb(), p.id, plus(-d * DAY_MS));
      recordDailyActivity(getDb(), p.id, plus(-d * DAY_MS + 3_600_000));
    }
    expect(statusOf(p.id, "LOGIN_STREAK_7", T0)).toBe("NEEDS_ACTION");
    expectAppError(() => claimTask(p.id, "LOGIN_STREAK_7", T0), 409, "TASK_NOT_COMPLETED");
  });
});

describe("積分帳本一致性", () => {
  it("每位使用者的帳本加總等於目前積分與 XP", () => {
    expect(ledgerMismatches()).toEqual([]);
    const negative = count("SELECT COUNT(*) FROM points_ledger WHERE balance_after < 0 OR xp_delta < 0");
    expect(negative).toBe(0);
  });
});
