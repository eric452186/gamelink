import { defineConfig, devices } from "@playwright/test";
import { CHAIN_E2E_PORT } from "./tests/e2e-chain/paths";

/**
 * 鏈上模式 E2E（npm run test:e2e:chain）：scripts/e2e-chain-server.ts 會啟動臨時的本機 Hardhat 節點、
 * 部署合約、建立暫存資料庫並以 NFT_MODE=chain 啟動網站。瀏覽器中的錢包是測試注入的 EIP-1193 物件，
 * 由測試程序以隨機產生的錢包簽名（不使用任何真實錢包或私鑰）。
 */
const baseURL = `http://localhost:${CHAIN_E2E_PORT}`;

export default defineConfig({
  testDir: "tests/e2e-chain",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report-chain" }]],
  use: {
    baseURL,
    channel: "chrome",
    locale: "zh-TW",
    timezoneId: "Asia/Taipei",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chain-desktop-chrome", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: "npx tsx scripts/e2e-chain-server.ts",
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: { E2E_CHAIN_PORT: String(CHAIN_E2E_PORT) },
    stdout: "pipe",
    stderr: "pipe",
  },
});
