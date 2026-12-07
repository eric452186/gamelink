import { test as base, expect, type Page } from "@playwright/test";

/** demo seed 的本機測試帳號（與 lib/seed/demo.ts 相同；只存在於 E2E 的暫存資料庫）。 */
export const DEMO = {
  player: { email: "player@example.test", password: "GameLinkDemo123!" },
  returning: { email: "returning@example.test", password: "GameLinkDemo123!" },
  admin: { email: "admin@example.test", password: "GameLinkAdmin123!" },
} as const;

type Account = { email: string; password: string };

/** 收集頁面上的 console error 與未捕捉例外；測試結束時檢查。 */
export function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`[console] ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`[pageerror] ${err.message}`));
  return errors;
}

/** 允許特定預期的錯誤（例如刻意造訪 404／403 頁面時瀏覽器記錄的資源載入失敗）。 */
export function unexpected(errors: string[], allow: RegExp[] = []): string[] {
  return errors.filter((e) => !allow.some((re) => re.test(e)));
}

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors = watchConsole(page);
      await use(errors);
      expect(errors, "頁面不應出現未處理的 console error").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export async function login(page: Page, account: Account, next?: string): Promise<void> {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(account.password);
  await page.locator("#password").press("Enter");
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

/** "NT$6,849" → 6849 */
export function parseTwd(text: string | null): number {
  const digits = (text ?? "").replace(/[^\d]/g, "");
  if (!digits) throw new Error(`無法解析金額：${text}`);
  return Number(digits);
}

/** 頁面本身不應出現水平捲動（表格在自己的容器內捲動不算）。 */
export async function expectNoPageOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${page.url()} 不應有整頁水平捲動`).toBeLessThanOrEqual(1);
}
