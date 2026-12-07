import { getDb, writeTx, type DB } from "@/lib/db";
import { checkStargatePath, gradeQuiz, publicQuiz } from "@/lib/domain/challenges";
import { levelFromXp } from "@/lib/domain/levels";
import { Errors } from "@/lib/errors";
import { currentStreak, longestStreak, taipeiDate } from "@/lib/time";
import { ADVENTURER_BADGE, issueAsset, publicAsset, type PublicAsset } from "./assets";
import { applyLedger } from "./ledger";
import { requireUserRow } from "./users";

export type TaskCode = "DAILY_LOGIN" | "DAILY_ADVENTURE" | "ADVANCED_CHALLENGE" | "LOGIN_STREAK_7";

export interface TaskRow {
  id: number;
  code: TaskCode;
  name: string;
  description: string;
  points_reward: number;
  xp_reward: number;
  frequency: "DAILY" | "ONCE";
  active: number;
  sort_order: number;
}

export type TaskStatus = "NEEDS_ACTION" | "CLAIMABLE" | "CLAIMED";

export interface TaskView {
  id: number;
  code: TaskCode;
  name: string;
  description: string;
  pointsReward: number;
  xpReward: number;
  frequency: "DAILY" | "ONCE";
  periodKey: string;
  status: TaskStatus;
  interactive: boolean;
  progressText: string | null;
}

const STREAK_TARGET = 7;

export function periodKeyFor(task: Pick<TaskRow, "frequency">, now: Date): string {
  return task.frequency === "DAILY" ? taipeiDate(now) : "ONCE";
}

function getTaskByCode(db: DB, code: string): TaskRow {
  const task = db.prepare("SELECT * FROM tasks WHERE code = ? AND active = 1").get(code) as TaskRow | undefined;
  if (!task) throw Errors.notFound("找不到此任務");
  return task;
}

function activityDates(db: DB, userId: number): string[] {
  return db
    .prepare("SELECT local_date FROM daily_activity WHERE user_id = ? ORDER BY local_date")
    .pluck()
    .all(userId) as string[];
}

/** 由伺服器判定任務完成條件（不信任前端）。 */
function isCompleted(db: DB, userId: number, task: TaskRow, periodKey: string, now: Date): boolean {
  switch (task.code) {
    case "DAILY_LOGIN":
      return Boolean(
        db.prepare("SELECT 1 FROM daily_activity WHERE user_id = ? AND local_date = ?").get(userId, taipeiDate(now)),
      );
    case "LOGIN_STREAK_7":
      return longestStreak(activityDates(db, userId)) >= STREAK_TARGET;
    default:
      return Boolean(
        db
          .prepare("SELECT 1 FROM task_progress WHERE user_id = ? AND task_id = ? AND period_key = ?")
          .get(userId, task.id, periodKey),
      );
  }
}

export function getTaskBoard(userId: number, now: Date = new Date()) {
  const db = getDb();
  const tasks = db.prepare("SELECT * FROM tasks WHERE active = 1 ORDER BY sort_order, id").all() as TaskRow[];
  const dates = activityDates(db, userId);
  const today = taipeiDate(now);
  const views: TaskView[] = tasks.map((task) => {
    const periodKey = periodKeyFor(task, now);
    const claimed = Boolean(
      db
        .prepare("SELECT 1 FROM task_claims WHERE user_id = ? AND task_id = ? AND period_key = ?")
        .get(userId, task.id, periodKey),
    );
    const completed = claimed || isCompleted(db, userId, task, periodKey, now);
    let progressText: string | null = null;
    if (task.code === "LOGIN_STREAK_7") {
      progressText = `目前連續 ${currentStreak(dates, today)} 天｜最長紀錄 ${longestStreak(dates)} 天（目標 ${STREAK_TARGET} 天）`;
    }
    return {
      id: task.id,
      code: task.code,
      name: task.name,
      description: task.description,
      pointsReward: task.points_reward,
      xpReward: task.xp_reward,
      frequency: task.frequency,
      periodKey,
      status: claimed ? "CLAIMED" : completed ? "CLAIMABLE" : "NEEDS_ACTION",
      interactive: task.code === "DAILY_ADVENTURE" || task.code === "ADVANCED_CHALLENGE",
      progressText,
    };
  });
  return { today, tasks: views, quiz: publicQuiz(userId, today) };
}

/** 互動任務完成：每日冒險（三題全對）、進階挑戰（星門三段抉擇）。答案只在伺服器端驗證。 */
export function completeTask(
  userId: number,
  code: string,
  payload: { answers?: Record<string, string>; path?: string[] },
  now: Date = new Date(),
): { passed: boolean; alreadyCompleted: boolean; correct?: number; total?: number; failedAt?: number | null } {
  const db = getDb();
  const task = getTaskByCode(db, code);
  const periodKey = periodKeyFor(task, now);

  let grade: { passed: boolean; correct?: number; total?: number; failedAt?: number | null };
  if (task.code === "DAILY_ADVENTURE") {
    if (!payload.answers) throw Errors.badRequest("請提供冒險問答的答案");
    grade = gradeQuiz(userId, periodKey, payload.answers);
  } else if (task.code === "ADVANCED_CHALLENGE") {
    if (!payload.path) throw Errors.badRequest("請提供星門解謎的抉擇路線");
    grade = checkStargatePath(payload.path);
  } else {
    throw Errors.rule(400, "AUTO_TASK", "此任務由系統依登入紀錄自動判定，請直接領取");
  }
  if (!grade.passed) return { ...grade, alreadyCompleted: false };

  const result = db
    .prepare(
      "INSERT OR IGNORE INTO task_progress (user_id, task_id, period_key, completed_at) VALUES (?, ?, ?, ?)",
    )
    .run(userId, task.id, periodKey, now.toISOString());
  return { ...grade, alreadyCompleted: result.changes === 0 };
}

export interface ClaimResult {
  taskCode: TaskCode;
  periodKey: string;
  pointsAwarded: number;
  xpAwarded: number;
  pointsAfter: number;
  xpAfter: number;
  levelBefore: string;
  levelAfter: string;
  leveledUp: boolean;
  issuedAsset: PublicAsset | null;
}

/**
 * 領取任務獎勵：BEGIN IMMEDIATE 交易 + UNIQUE(user_id, task_id, period_key)。
 * 重複或並行請求只會成功一次，其餘回 409 ALREADY_CLAIMED，且不會加分。
 * 進階挑戰的獎勵與「冒險者徽章」資格在同一交易中發放。
 */
export function claimTask(userId: number, code: string, now: Date = new Date()): ClaimResult {
  const db = getDb();
  return writeTx(db, () => {
    const task = getTaskByCode(db, code);
    const periodKey = periodKeyFor(task, now);
    const already = db
      .prepare("SELECT 1 FROM task_claims WHERE user_id = ? AND task_id = ? AND period_key = ?")
      .get(userId, task.id, periodKey);
    if (already) throw Errors.conflict("ALREADY_CLAIMED", "此任務本期已領取過獎勵");
    if (!isCompleted(db, userId, task, periodKey, now)) {
      throw Errors.rule(409, "TASK_NOT_COMPLETED", "尚未達成任務條件，無法領取");
    }
    db.prepare(
      "INSERT OR IGNORE INTO task_progress (user_id, task_id, period_key, completed_at) VALUES (?, ?, ?, ?)",
    ).run(userId, task.id, periodKey, now.toISOString());
    const claim = db
      .prepare(
        "INSERT INTO task_claims (user_id, task_id, period_key, claimed_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, task_id, period_key) DO NOTHING",
      )
      .run(userId, task.id, periodKey, now.toISOString());
    if (claim.changes === 0) throw Errors.conflict("ALREADY_CLAIMED", "此任務本期已領取過獎勵");
    const claimId = Number(claim.lastInsertRowid);

    const before = requireUserRow(db, userId);
    const entry = applyLedger(db, {
      userId,
      delta: task.points_reward,
      xpDelta: task.xp_reward,
      reason: "TASK_REWARD",
      sourceType: "TASK_CLAIM",
      sourceId: claimId,
      description: `${task.name}（${periodKey === "ONCE" ? "一次性" : periodKey}）`,
      now,
    });

    let issuedAsset: PublicAsset | null = null;
    if (task.code === "ADVANCED_CHALLENGE") {
      const has = db
        .prepare("SELECT 1 FROM assets WHERE user_id = ? AND asset_key = ?")
        .get(userId, ADVENTURER_BADGE.assetKey);
      if (!has) {
        issuedAsset = publicAsset(issueAsset(db, { userId, template: ADVENTURER_BADGE, sourceType: "TASK", now }));
      }
    }

    const levelBefore = levelFromXp(before.xp);
    const levelAfter = levelFromXp(entry.xp_after);
    return {
      taskCode: task.code,
      periodKey,
      pointsAwarded: task.points_reward,
      xpAwarded: task.xp_reward,
      pointsAfter: entry.balance_after,
      xpAfter: entry.xp_after,
      levelBefore: levelBefore.name,
      levelAfter: levelAfter.name,
      leveledUp: levelAfter.minXp > levelBefore.minXp,
      issuedAsset,
    };
  });
}
