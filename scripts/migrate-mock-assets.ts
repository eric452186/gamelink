import "./_env";
import { getDatabasePath, getNftMode } from "@/lib/config";
import { closeDb, getDb } from "@/lib/db";
import { migrateMockAssetsToEligible } from "@/lib/services/assets";

/**
 * mock → chain 遷移：把 MOCK_ISSUED 的模擬收藏明確改為 ELIGIBLE（待鑄造）。
 * - 必須先設定 NFT_MODE=chain；不加 --yes 只顯示預覽。
 * - MOCK 編號保留為歷史紀錄，不會被當成 tokenId；每筆資格產生新的 opaque claimId。
 */
function main() {
  const db = getDb();
  const pending = db.prepare("SELECT kind, COUNT(*) AS n FROM assets WHERE status = 'MOCK_ISSUED' GROUP BY kind ORDER BY kind").all() as { kind: string; n: number }[];
  const total = pending.reduce((s, r) => s + r.n, 0);
  console.log(`資料庫：${getDatabasePath()}`);
  console.log(`模擬收藏（MOCK_ISSUED）：${total} 筆${pending.length ? `（${pending.map((r) => `${r.kind} ${r.n}`).join("、")}）` : ""}`);
  if (getNftMode() !== "chain") {
    console.error("✖ 目前是 NFT_MODE=mock。請先在 .env.local 設定 NFT_MODE=chain 與合約地址，再執行遷移。");
    closeDb();
    process.exit(1);
  }
  if (!process.argv.includes("--yes")) {
    console.log("（預覽）確認後執行：npm run nft:migrate-mock -- --yes");
    closeDb();
    return;
  }
  const { migrated } = migrateMockAssetsToEligible(null);
  closeDb();
  console.log(`✔ 已將 ${migrated} 筆模擬收藏改為「待鑄造」（ELIGIBLE）。MOCK 編號保留為歷史紀錄，不是 tokenId。`);
}

main();
