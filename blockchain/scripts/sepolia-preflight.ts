/**
 * Sepolia 部署前檢查（唯讀：不送出任何交易，也不顯示任何私鑰）。
 *
 *   cd blockchain && npm run sepolia:preflight
 *
 * 檢查：
 * - 目前網路確實是 Sepolia（chainId 11155111）
 * - 部署者（SEPOLIA_DEPLOYER_PRIVATE_KEY 對應的地址）與 minter（SEPOLIA_MINTER_ADDRESS）：
 *   不可是 Hardhat 公開帳戶、兩者不可相同
 * - 根目錄 .env.sepolia.local 的 MINTER_PRIVATE_KEY 必須對應同一個 minter 地址（只比對地址）
 * - Sepolia ETH 是否足夠：部署者要能付兩份合約的部署費，minter 要能付至少 10 次鑄造
 */
import fs from "node:fs";
import path from "node:path";

import * as dotenv from "dotenv";
import hre, { ethers } from "hardhat";

const SEPOLIA_CHAIN_ID = 11155111n;
const HARDHAT_PUBLIC_MNEMONIC = "test test test test test test test test test test test junk";
/**
 * 一次鑄造的保守 gas 估計（含 tokenURI 字串儲存）。2026-12-07 實測：Sepolia 會員卡鑄造 gasUsed 1,022,913，
 * 本機 Hardhat 只要 214,170；Sepolia 現行 gas 計價下新增儲存的成本高很多。詳見 blockchain/README.md 第 7 節。
 */
const MINT_GAS = 1_100_000n;
const MIN_MINTS = 10n;
/** 費率可能在部署前上升，餘額至少要是預估值的 1.5 倍 */
const SAFETY_NUM = 3n;
const SAFETY_DEN = 2n;

type Line = { ok: boolean; text: string };

function publicHardhatAddresses(): Set<string> {
  const root = ethers.HDNodeWallet.fromPhrase(HARDHAT_PUBLIC_MNEMONIC, undefined, "m/44'/60'/0'/0");
  return new Set(Array.from({ length: 20 }, (_, i) => root.deriveChild(i).address.toLowerCase()));
}

/** 讀根目錄 Next.js 的 Sepolia 設定檔，只算出 minter 地址（不輸出私鑰）。 */
function nextProfileMinter(): { file: string; address: string | null; problem: string | null } {
  const file = path.resolve(hre.config.paths.root, "..", ".env.sepolia.local");
  if (!fs.existsSync(file)) return { file, address: null, problem: "找不到這個檔案" };
  const raw = dotenv.parse(fs.readFileSync(file)).MINTER_PRIVATE_KEY?.trim();
  if (!raw) return { file, address: null, problem: "MINTER_PRIVATE_KEY 尚未填寫" };
  const key = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    return { file, address: null, problem: "MINTER_PRIVATE_KEY 格式不正確（應為 64 個十六進位字元，可含 0x；請確認沒有多貼空白或引號）" };
  }
  return { file, address: new ethers.Wallet(key).address, problem: null };
}

const eth = (wei: bigint) => `${ethers.formatEther(wei)} ETH`;
const withMargin = (wei: bigint) => (wei * SAFETY_NUM) / SAFETY_DEN;

async function main(): Promise<void> {
  const lines: Line[] = [];
  const add = (ok: boolean, text: string) => lines.push({ ok, text });

  const { chainId } = await ethers.provider.getNetwork();
  let host = "（Hardhat 內建網路）";
  if ("url" in hre.network.config) {
    try {
      host = new URL(hre.network.config.url).host; // 只顯示主機名稱：網址路徑可能含 API key
    } catch {
      host = "（無法解析的網址）";
    }
  }
  console.log(`網路：${hre.network.name}（chainId ${chainId}），RPC 主機：${host}\n`);
  add(chainId === SEPOLIA_CHAIN_ID, chainId === SEPOLIA_CHAIN_ID ? "網路是 Sepolia（chainId 11155111）" : `chainId ${chainId} 不是 Sepolia：請用 npm run sepolia:preflight 執行`);

  const [deployerSigner] = await ethers.getSigners();
  if (!deployerSigner) throw new Error("找不到部署帳戶：請在 blockchain/.env 填寫 SEPOLIA_DEPLOYER_PRIVATE_KEY。");
  const deployer = deployerSigner.address;
  const publicSet = publicHardhatAddresses();
  add(!publicSet.has(deployer.toLowerCase()), `部署者（admin）地址：${deployer}${publicSet.has(deployer.toLowerCase()) ? " ← 這是 Hardhat 公開帳戶，私鑰人人皆知，不可使用" : ""}`);

  const minterRaw = process.env.MINTER_ADDRESS?.trim() || process.env.SEPOLIA_MINTER_ADDRESS?.trim() || "";
  let minter: string | null = null;
  if (!minterRaw) {
    add(false, "blockchain/.env 的 SEPOLIA_MINTER_ADDRESS 尚未填寫（minter 測試錢包的地址）");
  } else if (!ethers.isAddress(minterRaw) || ethers.getAddress(minterRaw) === ethers.ZeroAddress) {
    add(false, "SEPOLIA_MINTER_ADDRESS 不是有效的地址（應為 0x 開頭、共 42 個字元；這裡只填地址，不是私鑰）");
  } else {
    minter = ethers.getAddress(minterRaw);
    const isPublic = publicSet.has(minter.toLowerCase());
    add(!isPublic, `minter 地址：${minter}${isPublic ? " ← 這是 Hardhat 公開帳戶，不可使用" : ""}`);
    add(minter !== deployer, minter !== deployer ? "部署者與 minter 是不同錢包（admin／minter 職責分離）" : "部署者與 minter 是同一個錢包：請改用兩個不同的測試錢包");
  }

  const profile = nextProfileMinter();
  const profileName = path.relative(path.resolve(hre.config.paths.root, ".."), profile.file);
  if (profile.problem) {
    add(false, `${profileName}：${profile.problem}`);
  } else if (minter && profile.address !== minter) {
    add(false, `${profileName} 的 MINTER_PRIVATE_KEY 對應 ${profile.address}，與 SEPOLIA_MINTER_ADDRESS（${minter}）不同：兩處要是同一個 minter 錢包`);
  } else if (minter) {
    add(true, `${profileName} 的 MINTER_PRIVATE_KEY 對應同一個 minter 地址`);
  }

  const fee = await ethers.provider.getFeeData();
  const maxFee = fee.maxFeePerGas ?? fee.gasPrice ?? 0n;
  const minterForEstimate = minter ?? deployer;
  let deployGas = 0n;
  for (const name of ["GameLinkMembership", "GameLinkCollectibles"] as const) {
    const factory = await ethers.getContractFactory(name);
    const tx = await factory.getDeployTransaction(deployer, minterForEstimate);
    deployGas += await ethers.provider.estimateGas({ ...tx, from: deployer });
  }
  const deployCost = deployGas * maxFee;
  const mintCost = MINT_GAS * maxFee;
  console.log(`目前費率上限約 ${ethers.formatUnits(maxFee, "gwei")} gwei；部署兩份合約約 ${deployGas} gas（最多約 ${eth(deployCost)}），一次鑄造最多約 ${eth(mintCost)}\n`);

  const deployerBalance = await ethers.provider.getBalance(deployer);
  const needDeploy = withMargin(deployCost);
  add(
    deployerBalance >= needDeploy && deployerBalance > 0n,
    `部署者餘額 ${eth(deployerBalance)}（部署至少需要約 ${eth(needDeploy)}）${deployerBalance === 0n ? " ← 還沒有測試 ETH，請先到水龍頭領取" : ""}`,
  );
  if (minter) {
    const minterBalance = await ethers.provider.getBalance(minter);
    const needMint = withMargin(mintCost * MIN_MINTS);
    add(
      minterBalance >= needMint && minterBalance > 0n,
      `minter 餘額 ${eth(minterBalance)}（${MIN_MINTS} 次鑄造約需 ${eth(needMint)}）${minterBalance === 0n ? " ← 還沒有測試 ETH：可在 MetaMask 由部署者轉一點 Sepolia ETH 過去" : ""}`,
    );
  }

  for (const line of lines) console.log(`${line.ok ? "✔" : "✖"} ${line.text}`);
  console.log(`\n區塊瀏覽器：https://sepolia.etherscan.io/address/${deployer}`);
  if (minter) console.log(`區塊瀏覽器：https://sepolia.etherscan.io/address/${minter}`);

  if (lines.some((line) => !line.ok)) {
    console.log("\n尚未就緒：請依上方 ✖ 項目修正後再執行一次。");
    process.exitCode = 1;
    return;
  }
  console.log("\n全部通過，可以部署：npm run deploy:sepolia");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  // 錯誤訊息可能含 RPC 網址（可能帶 API key）：只保留主機名稱以外的內容
  console.error(message.replace(/https?:\/\/[^\s"']+/g, "[RPC]"));
  process.exitCode = 1;
});
