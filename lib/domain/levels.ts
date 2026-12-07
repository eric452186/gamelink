/**
 * 忠誠等級：完全由累積 XP 推導（不在資料庫另存可被改寫的等級欄位）。
 * VIP 是獨立的付費方案，不影響忠誠等級。
 */

export type LevelCode = "BRONZE" | "SILVER" | "GOLD" | "DIAMOND";

export interface LevelInfo {
  code: LevelCode;
  name: string;
  short: string;
  minXp: number;
  /** 升到下一級所需 XP；鑽石為 null */
  nextXp: number | null;
  color: string;
  perks: string[];
}

export const LEVELS: readonly LevelInfo[] = [
  {
    code: "BRONZE",
    name: "青銅會員",
    short: "青銅",
    minXp: 0,
    nextXp: 500,
    color: "#D49A6A",
    perks: ["免費數位會員卡", "每日任務與冒險挑戰", "基本商城（青銅商品）兌換與購買"],
  },
  {
    code: "SILVER",
    name: "白銀會員",
    short: "白銀",
    minXp: 500,
    nextXp: 1000,
    color: "#CBD5E1",
    perks: ["包含青銅全部權益", "白銀限定商品可兌換／購買（星夜騎士造型、幻影之刃收藏）"],
  },
  {
    code: "GOLD",
    name: "黃金會員",
    short: "黃金",
    minXp: 1000,
    nextXp: 1500,
    color: "#F5C76A",
    perks: ["包含白銀全部權益", "黃金限定商品（黃金龍徽章）", "黃金會員專屬活動"],
  },
  {
    code: "DIAMOND",
    name: "鑽石會員",
    short: "鑽石",
    minXp: 1500,
    nextXp: null,
    color: "#67E8F9",
    perks: ["包含黃金全部權益", "鑽石限定商品（鑽石創世徽章）", "鑽石會員專屬活動"],
  },
] as const;

export const LEVEL_CODES: readonly LevelCode[] = ["BRONZE", "SILVER", "GOLD", "DIAMOND"];

export function levelByCode(code: LevelCode): LevelInfo {
  const found = LEVELS.find((l) => l.code === code);
  if (!found) throw new Error(`未知等級 ${code}`);
  return found;
}

export function levelFromXp(xp: number): LevelInfo {
  const safe = Math.max(0, Math.floor(xp));
  let current = LEVELS[0];
  for (const level of LEVELS) {
    if (safe >= level.minXp) current = level;
  }
  return current;
}

export function levelRank(code: LevelCode): number {
  return LEVEL_CODES.indexOf(code);
}

/** 高等級可享下層福利 */
export function meetsLevel(userXp: number, required: LevelCode): boolean {
  return levelRank(levelFromXp(userXp).code) >= levelRank(required);
}

export interface XpProgress {
  level: LevelInfo;
  next: LevelInfo | null;
  xp: number;
  /** 本級已累積 */
  intoLevel: number;
  /** 本級總需求（鑽石為 null） */
  levelSpan: number | null;
  /** 距離下一級還差 */
  toNext: number | null;
  percent: number;
}

export function xpProgress(xp: number): XpProgress {
  const level = levelFromXp(xp);
  const idx = LEVELS.indexOf(level);
  const next = idx < LEVELS.length - 1 ? LEVELS[idx + 1] : null;
  if (!next) {
    return { level, next: null, xp, intoLevel: xp - level.minXp, levelSpan: null, toNext: null, percent: 100 };
  }
  const span = next.minXp - level.minXp;
  const into = xp - level.minXp;
  return {
    level,
    next,
    xp,
    intoLevel: into,
    levelSpan: span,
    toNext: next.minXp - xp,
    percent: Math.min(100, Math.max(0, Math.round((into / span) * 100))),
  };
}

/** SQL 版本的等級判斷（報表用），與 levelFromXp 保持一致 */
export const LEVEL_SQL_CASE = `CASE WHEN xp >= 1500 THEN 'DIAMOND' WHEN xp >= 1000 THEN 'GOLD' WHEN xp >= 500 THEN 'SILVER' ELSE 'BRONZE' END`;
