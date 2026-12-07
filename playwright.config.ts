import { defineConfig, devices } from "@playwright/test";

/**
 * E2E：以 production build（next start）在獨立埠執行，資料庫為每次全新的暫存 SQLite
 * （見 scripts/e2e-server.ts），不會碰到使用者的 data/gamelink.sqlite。
 *
 * 瀏覽器使用本機安裝的 Google Chrome（channel: "chrome"），不需另外下載 Playwright 瀏覽器。
 * 若電腦沒有 Chrome，可執行 npx playwright install chromium 後把 channel 拿掉。
 *
 * 兩個旅程會改變共用的 demo 資料（領取每日任務、購買、送出活動），因此固定單一 worker、依檔名順序執行。
 */
const PORT = Number(process.env.E2E_PORT ?? 3210);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    channel: "chrome",
    locale: "zh-TW",
    timezoneId: "Asia/Taipei",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop-chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } },
    },
    {
      // 手機版只跑 RWD／空狀態／權限頁面巡覽（不重跑會改變 demo 資料的旅程）
      name: "mobile-chrome",
      testMatch: /responsive\.spec\.ts/,
      use: { ...devices["Pixel 7"], channel: "chrome" },
    },
  ],
  webServer: {
    command: "npx tsx scripts/e2e-server.ts",
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { E2E_PORT: String(PORT) },
    stdout: "pipe",
    stderr: "pipe",
  },
});
