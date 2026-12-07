import "./_env";
import fs from "node:fs";
import path from "node:path";
import { getDatabasePath } from "@/lib/config";
import { closeDb, getDb } from "@/lib/db";
import { seedDemoData } from "@/lib/seed/demo";

/**
 * 本機 demo 重置：刪除 SQLite 檔 → 重新 migrate → 重新 seed。
 * 安全限制：必須加上 --yes；拒絕 NODE_ENV=production；資料庫在專案目錄外時需再加 --force-path。
 */
async function main() {
  const file = getDatabasePath();
  if (process.env.NODE_ENV === "production") {
    console.error("✖ 拒絕在 NODE_ENV=production 執行 reset。");
    process.exit(1);
  }
  if (!process.argv.includes("--yes")) {
    console.error(`⚠ 這會刪除本機資料庫並重建 demo 資料：\n  ${file}\n請先停止 npm run dev，確認後執行：npm run db:reset -- --yes`);
    process.exit(1);
  }
  if (file === ":memory:") {
    console.error("✖ DATABASE_PATH 為 :memory:，沒有可重置的檔案。");
    process.exit(1);
  }
  const rel = path.relative(process.cwd(), file);
  if ((rel.startsWith("..") || path.isAbsolute(rel)) && !process.argv.includes("--force-path")) {
    console.error(`✖ 資料庫位於專案目錄之外（${file}），為避免誤刪，請加上 --force-path 再確認一次。`);
    process.exit(1);
  }
  for (const target of [file, `${file}-wal`, `${file}-shm`]) {
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
      console.log(`已刪除 ${target}`);
    }
  }
  getDb();
  const s = await seedDemoData();
  closeDb();
  console.log(`✔ 重置完成：玩家 ${s.players} 人、訂單 ${s.orders} 筆、模擬營收 NT$${s.revenue}`);
  if (s.notes.length) console.log(`  （${s.notes.length} 個模擬行為因商業規則未成立而略過）`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
