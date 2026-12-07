import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { LEVEL_SQL_CASE, levelFromXp, meetsLevel, xpProgress } from "@/lib/domain/levels";

describe("忠誠等級完全由 XP 推導", () => {
  it.each([
    [0, "BRONZE"],
    [499, "BRONZE"],
    [500, "SILVER"],
    [999, "SILVER"],
    [1000, "GOLD"],
    [1499, "GOLD"],
    [1500, "DIAMOND"],
    [99999, "DIAMOND"],
  ] as const)("XP %i → %s", (xp, code) => {
    expect(levelFromXp(xp).code).toBe(code);
  });

  it("高等級可享下層福利，低等級不可越級", () => {
    expect(meetsLevel(1000, "SILVER")).toBe(true);
    expect(meetsLevel(1000, "GOLD")).toBe(true);
    expect(meetsLevel(999, "GOLD")).toBe(false);
    expect(meetsLevel(0, "BRONZE")).toBe(true);
    expect(meetsLevel(1499, "DIAMOND")).toBe(false);
  });

  it("XP 進度與距離下一級", () => {
    const p = xpProgress(400);
    expect(p.level.code).toBe("BRONZE");
    expect(p.next?.code).toBe("SILVER");
    expect(p.toNext).toBe(100);
    expect(p.percent).toBe(80);

    const top = xpProgress(1600);
    expect(top.level.code).toBe("DIAMOND");
    expect(top.next).toBeNull();
    expect(top.toNext).toBeNull();
    expect(top.percent).toBe(100);
  });

  it("SQL 版等級判斷（報表用）與 TypeScript 版一致", () => {
    const db = new Database(":memory:");
    try {
      for (const xp of [0, 499, 500, 999, 1000, 1499, 1500, 5000]) {
        const code = db.prepare(`SELECT ${LEVEL_SQL_CASE} AS code FROM (SELECT ? AS xp)`).pluck().get(xp);
        expect(code).toBe(levelFromXp(xp).code);
      }
    } finally {
      db.close();
    }
  });
});
