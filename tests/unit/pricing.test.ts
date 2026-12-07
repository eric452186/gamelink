import { describe, expect, it } from "vitest";
import { VIP_PLAN, cashRewardPoints, discountedPrice, formatPrice } from "@/lib/domain/catalog";
import { QUIZ_BANK, checkStargatePath, dailyQuiz, gradeQuiz, publicQuiz } from "@/lib/domain/challenges";

describe("價格、折扣與消費回饋", () => {
  it("九折為整數四捨五入", () => {
    expect(discountedPrice(199)).toBe(179);
    expect(discountedPrice(299)).toBe(269);
    expect(discountedPrice(399)).toBe(359);
    expect(discountedPrice(15)).toBe(14); // 13.5 → 14
    expect(discountedPrice(25)).toBe(23); // 22.5 → 23
    expect(discountedPrice(10)).toBe(9);
  });

  it("實付每 NT$10 回饋 1 積分（無條件捨去）", () => {
    expect(cashRewardPoints(199)).toBe(19);
    expect(cashRewardPoints(179)).toBe(17);
    expect(cashRewardPoints(9)).toBe(0);
    expect(cashRewardPoints(0)).toBe(0);
  });

  it("VIP 方案為 NT$149／30 天", () => {
    expect(VIP_PLAN.priceTwd).toBe(149);
    expect(VIP_PLAN.days).toBe(30);
  });

  it("價格顯示區分 NT$ 與積分", () => {
    expect(formatPrice("TWD", 199)).toBe("NT$199");
    expect(formatPrice("POINTS", 1500)).toBe("1,500 積分");
  });
});

describe("模擬遊戲挑戰（答案只在伺服器）", () => {
  it("每日問答依玩家與台北日期固定挑三題且不重複", () => {
    const a = dailyQuiz(1, "2026-12-07");
    expect(a).toHaveLength(3);
    expect(new Set(a.map((q) => q.id)).size).toBe(3);
    expect(dailyQuiz(1, "2026-12-07").map((q) => q.id)).toEqual(a.map((q) => q.id));
  });

  it("給前端的題目不含答案", () => {
    for (const q of publicQuiz(7, "2026-12-07")) expect(q).not.toHaveProperty("answer");
  });

  it("三題全對才算通過", () => {
    const qs = dailyQuiz(3, "2026-12-07");
    const right = Object.fromEntries(qs.map((q) => [q.id, q.answer]));
    expect(gradeQuiz(3, "2026-12-07", right)).toEqual({ correct: 3, total: 3, passed: true });
    const wrong = { ...right, [qs[0].id]: qs[0].answer === "a" ? "b" : "a" };
    expect(gradeQuiz(3, "2026-12-07", wrong)).toMatchObject({ correct: 2, passed: false });
    expect(gradeQuiz(3, "2026-12-07", {}).correct).toBe(0);
  });

  it("星門解謎三段抉擇", () => {
    expect(checkStargatePath(["CAVE", "TORCH", "EAST"])).toEqual({ passed: true, failedAt: null });
    expect(checkStargatePath(["FOREST", "TORCH", "EAST"]).failedAt).toBe(0);
    expect(checkStargatePath(["CAVE", "KEY", "EAST"]).failedAt).toBe(1);
    expect(checkStargatePath(["CAVE", "TORCH", "EAST", "EAST"]).passed).toBe(false);
    expect(checkStargatePath([]).passed).toBe(false);
  });

  it("題庫每題答案都在選項內", () => {
    for (const q of QUIZ_BANK) expect(q.options.map((o) => o.id)).toContain(q.answer);
  });
});
