/**
 * 鏈上模式 E2E 專用伺服器（由 playwright.chain.config.ts 啟動，不需手動執行）：
 * 1. 在隨機空閒埠啟動本機 Hardhat 節點並部署兩個合約（帳戶 #0 admin、#1 minter——Hardhat 公開測試帳戶，
 *    只存在於這個臨時本機鏈，絕不用於任何真實網路）；
 * 2. 建立全新的暫存 SQLite（不碰 data/gamelink.sqlite），以 NFT_MODE=chain 寫入 demo seed；
 * 3. 以 production 模式（next start）在獨立埠啟動網站；結束時一併關閉 Hardhat 節點。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHAIN_E2E_INFO_FILE, CHAIN_E2E_PORT, type ChainE2EInfo } from "../tests/e2e-chain/paths";
import { deployGameLink, hardhatAccount, startHardhatNode } from "../tests/chain/hardhat";

const root = process.cwd();
const port = String(CHAIN_E2E_PORT);
const dbFile = path.join(os.tmpdir(), "gamelink-e2e", `e2e-chain-${Date.now()}-${process.pid}.sqlite`);

async function main() {
  if (!fs.existsSync(path.join(root, ".next", "BUILD_ID"))) {
    console.error("✖ 找不到 production build。請改用 npm run test:e2e:chain（會先執行 next build）。");
    process.exit(1);
  }
  const chain = await startHardhatNode();
  const { membership, collectibles } = await deployGameLink(chain.provider);
  const info: ChainE2EInfo = {
    rpcUrl: chain.url,
    chainId: 31337,
    membership: await membership.getAddress(),
    collectibles: await collectibles.getAddress(),
    origin: `http://localhost:${port}`,
  };
  chain.provider.destroy();

  const env: Record<string, string> = {
    DATABASE_PATH: dbFile,
    NFT_MODE: "chain",
    APP_ORIGIN: info.origin,
    SHOW_DEMO_CREDENTIALS: "true",
    CHAIN_ID: String(info.chainId),
    RPC_URL: info.rpcUrl,
    MEMBERSHIP_CONTRACT_ADDRESS: info.membership,
    COLLECTIBLES_CONTRACT_ADDRESS: info.collectibles,
    MINTER_PRIVATE_KEY: hardhatAccount(1).privateKey,
    NFT_FROM_BLOCK: "0",
    MINT_RECEIPT_TIMEOUT_MS: "15000",
    // 設成空字串而不是刪除：next start 會從 .env.local 補上「未定義」的變數（例如 Sepolia 設定的 GitHub Pages 與 Etherscan 網址），
    // 空字串則維持不變；lib/config 視空字串為未設定（tokenURI 指向本站、本機鏈不產生 explorer 連結）
    NFT_METADATA_BASE_URL: "",
    EXPLORER_BASE_URL: "",
  };
  // 先設定環境變數再載入 lib（不讀使用者 .env.local 的任何設定）
  Object.assign(process.env, env);

  const { closeDb, getDb } = await import("@/lib/db");
  const { seedDemoData } = await import("@/lib/seed/demo");
  getDb();
  const summary = await seedDemoData();
  closeDb();
  fs.mkdirSync(path.dirname(CHAIN_E2E_INFO_FILE), { recursive: true });
  fs.writeFileSync(CHAIN_E2E_INFO_FILE, JSON.stringify(info, null, 2));
  console.log(`[e2e:chain] 本機鏈 ${info.rpcUrl}（chain 31337）會員卡合約 ${info.membership}、收藏合約 ${info.collectibles}`);
  console.log(`[e2e:chain] 暫存資料庫：${dbFile}（玩家 ${summary.players} 人、資產資格 ${summary.assets} 筆，皆為待鑄造）`);

  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "-p", port], { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  let stopping = false;
  const stop = async (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    if (!child.killed) child.kill(signal);
    await chain.stop();
  };
  process.on("SIGINT", () => void stop("SIGINT"));
  process.on("SIGTERM", () => void stop("SIGTERM"));
  child.on("exit", async (code, signal) => {
    await chain.stop();
    process.exit(code ?? (signal ? 0 : 1));
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
