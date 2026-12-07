/**
 * 時間工具：資料庫一律存 UTC ISO 字串（Date#toISOString），
 * 業務日界（每日任務、DAU、報表）一律以 Asia/Taipei 的日期 YYYY-MM-DD 計算。
 */

export const TAIPEI_TZ = "Asia/Taipei";
export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 台灣自 1980 年起不實施日光節約時間，固定 UTC+8。
 * 這裡刻意不用 Intl.DateTimeFormat：不同 ICU 版本（Node 與各瀏覽器）輸出的空白字元不同
 * （例如 Node ICU 79 在日期與時間之間用 U+2009），會造成伺服器與瀏覽器渲染結果不一致（hydration mismatch）。
 * tests/unit/time.test.ts 會與 Intl 的 formatToParts 交叉比對。
 */
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 取得台北當地的年月日時分。 */
export function taipeiParts(d: Date): { year: number; month: number; day: number; hour: number; minute: number } {
  const t = new Date(d.getTime() + TAIPEI_OFFSET_MS);
  return {
    year: t.getUTCFullYear(),
    month: t.getUTCMonth() + 1,
    day: t.getUTCDate(),
    hour: t.getUTCHours(),
    minute: t.getUTCMinutes(),
  };
}

/** 回傳台北日期字串 YYYY-MM-DD。 */
export function taipeiDate(d: Date = new Date()): string {
  const p = taipeiParts(d);
  return `${String(p.year).padStart(4, "0")}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** 日期字串加減天數（純日曆運算，與時區無關）。 */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 兩個日期字串相差幾天（b - a）。 */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}

/** 以 today 為結尾的連續 n 個日期（由舊到新）。 */
export function lastNDates(today: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

/** 台北某日 00:00 對應的 UTC 時刻。 */
export function taipeiDayStart(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+08:00`);
}

export function isoNow(now: Date = new Date()): string {
  return now.toISOString();
}

export function addMs(iso: string | Date, ms: number): Date {
  const t = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  return new Date(t + ms);
}

/** 顯示用：台北時間 YYYY/MM/DD HH:mm */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  const p = taipeiParts(new Date(t));
  return `${String(p.year).padStart(4, "0")}/${pad2(p.month)}/${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** 顯示用：台北日期 YYYY/MM/DD */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  return taipeiDate(new Date(t)).replaceAll("-", "/");
}

/** 計算一串日期中最長的連續天數（日期需為 YYYY-MM-DD，可未排序、可重複）。 */
export function longestStreak(dates: string[]): number {
  const unique = Array.from(new Set(dates)).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of unique) {
    run = prev !== null && diffDays(prev, d) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return best;
}

/** 以 endDate 為結尾往回的連續天數（endDate 當天沒有紀錄則為 0）。 */
export function currentStreak(dates: string[], endDate: string): number {
  const set = new Set(dates);
  let n = 0;
  let cursor = endDate;
  while (set.has(cursor)) {
    n += 1;
    cursor = addDays(cursor, -1);
  }
  return n;
}
