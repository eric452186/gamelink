import { describe, expect, it } from "vitest";
import {
  addDays,
  currentStreak,
  diffDays,
  formatDate,
  formatDateTime,
  lastNDates,
  longestStreak,
  taipeiDate,
  taipeiDayStart,
} from "@/lib/time";

describe("Asia/Taipei 日界", () => {
  it("UTC 15:59:59 仍是台北當天，UTC 16:00 進入台北隔天", () => {
    expect(taipeiDate(new Date("2026-12-06T15:59:59.999Z"))).toBe("2026-12-06");
    expect(taipeiDate(new Date("2026-12-06T16:00:00.000Z"))).toBe("2026-12-07");
  });

  it("台北某日 00:00 對應 UTC 前一天 16:00", () => {
    expect(taipeiDayStart("2026-12-07").toISOString()).toBe("2026-12-06T16:00:00.000Z");
  });

  it("日期加減可跨月、跨年與閏年", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(diffDays("2026-12-01", "2026-12-07")).toBe(6);
    expect(diffDays("2026-12-31", "2027-01-01")).toBe(1);
  });

  it("最近 7 個台北日期：由舊到新且包含今天", () => {
    expect(lastNDates("2026-12-07", 7)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
    ]);
  });

  it("連續登入天數以 distinct 日期計算", () => {
    expect(longestStreak(["2026-12-03", "2026-12-01", "2026-12-02", "2026-12-02", "2026-12-05"])).toBe(3);
    expect(longestStreak([])).toBe(0);
    expect(longestStreak(["2026-12-31", "2027-01-01"])).toBe(2);
    expect(currentStreak(["2026-12-05", "2026-12-06", "2026-12-07"], "2026-12-07")).toBe(3);
    expect(currentStreak(["2026-12-05", "2026-12-06"], "2026-12-07")).toBe(0);
  });

  it("顯示日期一律使用台北時區", () => {
    expect(formatDate("2026-12-06T16:30:00.000Z")).toBe("2026/12/07");
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });

  it("日期時間格式固定為 YYYY/MM/DD HH:mm（一般空白，不受 ICU 版本影響）", () => {
    expect(formatDateTime("2026-12-04T15:30:00.000Z")).toBe("2026/12/04 23:30");
    expect(formatDateTime("2026-12-06T16:05:00.000Z")).toBe("2026/12/07 00:05");
    expect(formatDateTime(undefined)).toBe("—");
    expect(formatDateTime("bad")).toBe("—");
  });

  it("固定 UTC+8 的計算與 Intl（Asia/Taipei）逐欄位一致", () => {
    const intl = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const start = Date.UTC(2024, 0, 1);
    const end = Date.UTC(2032, 0, 1);
    // 以固定步長（約 7.3 小時，與整點錯開）掃過 8 年，涵蓋所有月份、年界與閏年
    for (let t = start; t < end; t += 7 * 3_600_000 + 17 * 60_000 + 13_000) {
      const d = new Date(t);
      const parts = Object.fromEntries(intl.formatToParts(d).map((x) => [x.type, x.value]));
      const expected = `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
      expect(formatDateTime(d.toISOString())).toBe(expected);
      expect(taipeiDate(d)).toBe(`${parts.year}-${parts.month}-${parts.day}`);
    }
  });
});
