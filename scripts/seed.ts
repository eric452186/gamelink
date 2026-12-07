import "./_env";
import { getDatabasePath } from "@/lib/config";
import { closeDb } from "@/lib/db";
import { seedDemoData } from "@/lib/seed/demo";

async function main() {
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--allow-production")) {
    console.error("✖ 拒絕在 NODE_ENV=production 建立 demo 帳號（demo 密碼只能用於本機展示）。");
    process.exit(1);
  }
  console.log(`資料庫：${getDatabasePath()}`);
  const started = Date.now();
  const s = await seedDemoData();
  closeDb();
  if (s.skipped) {
    console.log("ℹ 已存在 demo 資料，seed 不會覆蓋現有資料。若要重建請執行：npm run db:reset -- --yes");
    return;
  }
  console.log(`✔ demo 資料建立完成（${Date.now() - started} ms）`);
  console.log(`  玩家 ${s.players} 人、訂單 ${s.orders} 筆、模擬營收 NT$${s.revenue}、資產資格 ${s.assets} 筆、行銷活動 ${s.campaigns} 個`);
  if (s.notes.length) {
    console.log(`  （${s.notes.length} 個模擬行為因商業規則未成立而略過，屬正常現象）`);
    for (const n of s.notes.slice(0, 20)) console.log(`   - ${n}`);
  }
  console.log(
    "Demo 帳號：player@example.test / GameLinkDemo123!、returning@example.test / GameLinkDemo123!、admin@example.test / GameLinkAdmin123!",
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
