/**
 * Playwright E2E 專用伺服器（由 playwright.config.ts 的 webServer 啟動，不需手動執行）。
 *
 * 1. 在作業系統暫存目錄建立「全新」的 SQLite（檔名含時間戳與 PID），絕不碰 data/gamelink.sqlite，
 *    也不刪除任何既有檔案；
 * 2. 套用 migration 並寫入 demo seed（日期相對於今天）；
 * 3. 以 production 模式（next start）在獨立埠啟動（預設 3210，可與 npm run dev 同時存在）。
 *
 * 需要先有 production build：npm run test:e2e 會先執行 next build。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const port = process.env.E2E_PORT?.trim() || "3210";
const root = process.cwd();
const dbFile = path.join(os.tmpdir(), "gamelink-e2e", `e2e-${Date.now()}-${process.pid}.sqlite`);

const env = {
  DATABASE_PATH: dbFile,
  NFT_MODE: "mock",
  APP_ORIGIN: `http://localhost:${port}`,
  SHOW_DEMO_CREDENTIALS: "true",
};
// 先設定環境變數再載入 lib（避免任何模組在載入時讀到使用者的 .env.local）
Object.assign(process.env, env);

async function main() {
  if (!fs.existsSync(path.join(root, ".next", "BUILD_ID"))) {
    console.error("✖ 找不到 production build。請改用 npm run test:e2e（會先執行 next build）。");
    process.exit(1);
  }
  const { closeDb, getDb } = await import("@/lib/db");
  const { seedDemoData } = await import("@/lib/seed/demo");
  getDb();
  const summary = await seedDemoData();
  closeDb();
  console.log(`[e2e] 暫存資料庫：${dbFile}（玩家 ${summary.players} 人、訂單 ${summary.orders} 筆）`);

  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "-p", port], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  const stop = (signal: NodeJS.Signals) => {
    if (!child.killed) child.kill(signal);
  };
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 0 : 1)));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
