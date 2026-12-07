/**
 * 授予／撤銷 MINTER_ROLE 的共用邏輯（由 minter-grant.ts、minter-revoke.ts 呼叫）。
 *
 * 用途：讓另一台電腦的網站用「它自己的」minter 測試錢包鑄造，不必把現有 minter 的私鑰交給別人；
 * 不再需要時可以撤銷。交易由 admin（部署者）送出：Sepolia 用 blockchain/.env 的
 * SEPOLIA_DEPLOYER_PRIVATE_KEY，本機用 Hardhat Account #0。這裡只需要對方 minter 的「地址」。
 *
 * 用法（macOS，在 blockchain/ 底下）：
 *   預覽（不送交易）：MINTER=0x... npm run minter:grant:sepolia
 *   確認後送出：      MINTER=0x... CONFIRM=yes npm run minter:grant:sepolia
 *   撤銷：            MINTER=0x... CONFIRM=yes npm run minter:revoke:sepolia（一樣可以先不加 CONFIRM 預覽）
 *   本機節點：把 :sepolia 換成 :local。
 * Windows PowerShell：$env:MINTER="0x..."; $env:CONFIRM="yes"; npm run minter:grant:sepolia
 *
 * 環境變數：
 *   MINTER            要授予／撤銷 MINTER_ROLE 的地址（必填；只填地址，不是私鑰）
 *   CONFIRM           設為 yes 才會送出交易；沒有設定時只預覽
 *   ALLOW_PRIMARY     撤銷部署紀錄裡的主要 minter 時必須設為 yes（避免誤撤自己網站正在用的 minter）
 *   DEPLOYMENTS_FILE  部署紀錄路徑，預設 deployments/<network>.json
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import hre, { ethers } from "hardhat";

export type MinterRoleAction = "grant" | "revoke";

const LOCAL_CHAIN_ID = 31337n;
const SEPOLIA_CHAIN_ID = 11155111n;
const EXPLORER_BY_CHAIN_ID: Record<string, string> = { "11155111": "https://sepolia.etherscan.io" };

// Hardhat 預設助記詞（`npm run node` 列出的 20 個帳戶，私鑰全世界公開）：非本機網路不可授權給這些地址
const HARDHAT_PUBLIC_MNEMONIC = "test test test test test test test test test test test junk";
const hardhatAccountsRoot = ethers.HDNodeWallet.fromPhrase(HARDHAT_PUBLIC_MNEMONIC, undefined, "m/44'/60'/0'/0");
const PUBLIC_HARDHAT_ACCOUNTS = new Set(
  Array.from({ length: 20 }, (_, i) => hardhatAccountsRoot.deriveChild(i).address.toLowerCase()),
);

interface DeploymentRecord {
  chainId: number;
  membershipAddress: string;
  collectiblesAddress: string;
  admin: string;
  minter: string;
}

function readDeployment(networkName: string, chainId: bigint): DeploymentRecord {
  const file = path.resolve(
    process.env.DEPLOYMENTS_FILE?.trim() || path.join(hre.config.paths.root, "deployments", `${networkName}.json`),
  );
  let record: DeploymentRecord;
  try {
    record = JSON.parse(readFileSync(file, "utf8")) as DeploymentRecord;
  } catch {
    throw new Error(`讀不到部署紀錄 ${file}：請先部署（npm run deploy:local／deploy:sepolia），或以 DEPLOYMENTS_FILE 指定路徑。`);
  }
  if (BigInt(record.chainId) !== chainId) {
    throw new Error(`部署紀錄 ${file} 的 chainId（${record.chainId}）與目前網路（${chainId}）不同。`);
  }
  return record;
}

/** 讀取 MINTER。不把輸入內容印出來：萬一貼成私鑰，也不會再出現在畫面上。 */
function readTarget(command: string): string {
  const input = process.env.MINTER?.trim();
  if (!input) {
    throw new Error(`請用環境變數 MINTER 指定 minter 地址，例如：MINTER=0x... ${command}`);
  }
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(input)) {
    throw new Error(
      "MINTER 看起來是私鑰，不是地址：這裡只能填 0x 開頭、共 42 個字元的地址。" +
        "這把私鑰已經出現在終端機紀錄裡，請把它當作外洩，改用新的 minter 帳號。",
    );
  }
  if (!ethers.isAddress(input) || ethers.getAddress(input) === ethers.ZeroAddress) {
    throw new Error("MINTER 不是有效的地址：應為 0x 開頭、共 42 個字元（只填地址，不是私鑰）。");
  }
  return ethers.getAddress(input);
}

function printGrantNext(balance: bigint, isLocal: boolean): void {
  console.log("\n下一步（在對方的電腦）：");
  console.log(
    `  1. 這個 minter 要有一點測試 ETH 支付鑄造 gas（目前 ${ethers.formatEther(balance)} ETH）` +
      `${isLocal ? "" : "，例如從你的 MetaMask 轉 0.01 SepoliaETH 給它"}。`,
  );
  console.log("  2. 在他自己的 .env.local 把 MINTER_PRIVATE_KEY 設為這個 minter 帳號的私鑰（只留在他的電腦，不要傳給任何人）。");
  console.log("  3. 執行 npm run nft:check-chain，確認出現「minter 有 MINTER_ROLE」。");
}

async function run(action: MinterRoleAction): Promise<void> {
  const verb = action === "grant" ? "授予" : "撤銷";
  const networkName = hre.network.name;
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== LOCAL_CHAIN_ID && chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(`拒絕執行：chainId ${chainId} 不是本機 Hardhat（31337）或 Sepolia（11155111）。本專題不碰主網或其他網路。`);
  }
  const isLocal = chainId === LOCAL_CHAIN_ID;
  const command = `npm run minter:${action}:${isLocal ? "local" : "sepolia"}`;
  if (networkName === "hardhat") {
    throw new Error(`Hardhat 內建的暫時網路沒有已部署的合約：本機請先 npm run node、npm run deploy:local，再執行 ${command}。`);
  }

  const target = readTarget(command);
  const record = readDeployment(networkName, chainId);
  const [signer] = await ethers.getSigners();
  if (!signer) {
    throw new Error("找不到 admin 帳戶。");
  }
  const admin = ethers.getAddress(signer.address);

  if (target === admin) {
    throw new Error("MINTER 不能是 admin 本身：admin 只負責授權，不負責鑄造（職責分離）。");
  }
  if (action === "grant" && !isLocal && PUBLIC_HARDHAT_ACCOUNTS.has(target.toLowerCase())) {
    throw new Error(`拒絕授權：${target} 是 Hardhat 公開的預設測試帳戶，私鑰人人皆知，不可在 ${networkName} 擁有鑄造權限。`);
  }
  const isPrimary = target === ethers.getAddress(record.minter);
  if (action === "revoke" && isPrimary && process.env.ALLOW_PRIMARY?.trim() !== "yes") {
    throw new Error(
      `${target} 是部署紀錄裡的主要 minter（你自己的網站正在用）。撤銷後你的網站就不能鑄造；` +
        "確定要撤銷，請再加上 ALLOW_PRIMARY=yes。",
    );
  }

  const contracts = await Promise.all(
    (
      [
        ["會員卡合約", record.membershipAddress],
        ["收藏品合約", record.collectiblesAddress],
      ] as const
    ).map(async ([label, address]) => {
      if ((await ethers.provider.getCode(address)) === "0x") {
        throw new Error(`${label} ${address} 上沒有合約程式碼（本機鏈重新啟動後需要重新部署）。`);
      }
      return { label, address, contract: await ethers.getContractAt("GameLinkSoulbound721", address) };
    }),
  );
  const MINTER_ROLE = await contracts[0].contract.MINTER_ROLE();
  const DEFAULT_ADMIN_ROLE = await contracts[0].contract.DEFAULT_ADMIN_ROLE();

  const [adminBalance, targetBalance] = await Promise.all([
    ethers.provider.getBalance(admin),
    ethers.provider.getBalance(target),
  ]);
  console.log(`網路：${networkName}（chainId ${chainId}）`);
  console.log(`admin（送出交易）：${admin}，餘額 ${ethers.formatEther(adminBalance)} ETH`);
  console.log(
    `要${verb}鑄造權限的地址：${target}${isPrimary ? "（部署紀錄裡的主要 minter）" : ""}，` +
      `餘額 ${ethers.formatEther(targetBalance)} ETH\n`,
  );

  const pending: typeof contracts = [];
  for (const c of contracts) {
    if (!(await c.contract.hasRole(DEFAULT_ADMIN_ROLE, admin))) {
      throw new Error(`${c.label} 的 admin 不是 ${admin}：只有部署時的 admin 能${verb}權限（請確認 blockchain/.env 的部署者私鑰）。`);
    }
    const has = await c.contract.hasRole(MINTER_ROLE, target);
    const needs = action === "grant" ? !has : has;
    console.log(`${c.label} ${c.address}：目前${has ? "有" : "沒有"} MINTER_ROLE${needs ? `，需要${verb}` : "，不需要變更"}`);
    if (needs) {
      pending.push(c);
    }
  }

  if (pending.length === 0) {
    console.log("\n兩份合約都不需要變更，沒有送出交易。");
    if (action === "grant") {
      printGrantNext(targetBalance, isLocal);
    }
    return;
  }

  const fee = await ethers.provider.getFeeData();
  const maxFee = fee.maxFeePerGas ?? fee.gasPrice ?? 0n;
  let gas = 0n;
  for (const c of pending) {
    gas +=
      action === "grant"
        ? await c.contract.grantRole.estimateGas(MINTER_ROLE, target)
        : await c.contract.revokeRole.estimateGas(MINTER_ROLE, target);
  }
  const maxCost = gas * maxFee;
  console.log(`\n要送出 ${pending.length} 筆交易：預估 ${gas} gas，費用上限約 ${ethers.formatEther(maxCost)} ETH`);
  if (adminBalance < maxCost) {
    throw new Error("admin 餘額不足以支付 gas，請先轉一點測試 ETH 給 admin。");
  }

  if (process.env.CONFIRM?.trim() !== "yes") {
    console.log("\n這只是預覽，沒有送出任何交易。確認上面的地址無誤後，加上 CONFIRM=yes 再執行一次：");
    console.log(`  MINTER=${target} CONFIRM=yes ${command}`);
    return;
  }

  const explorer = EXPLORER_BY_CHAIN_ID[chainId.toString()];
  console.log("");
  for (const c of pending) {
    const tx =
      action === "grant"
        ? await c.contract.grantRole(MINTER_ROLE, target)
        : await c.contract.revokeRole(MINTER_ROLE, target);
    console.log(`${c.label}：已送出 ${tx.hash}，等待區塊確認…`);
    if (explorer) {
      console.log(`  ${explorer}/tx/${tx.hash}`);
    }
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new Error(`${c.label} 的交易執行失敗。`);
    }
    console.log(`  已確認（區塊 ${receipt.blockNumber}）`);
  }

  console.log("\n送出後再核對一次：");
  let allOk = true;
  for (const c of contracts) {
    const has = await c.contract.hasRole(MINTER_ROLE, target);
    const ok = action === "grant" ? has : !has;
    allOk &&= ok;
    console.log(`${ok ? "✔" : "✖"} ${c.label}：${has ? "有" : "沒有"} MINTER_ROLE`);
  }
  if (!allOk) {
    process.exitCode = 1;
    return;
  }
  if (action === "grant") {
    printGrantNext(targetBalance, isLocal);
  } else {
    console.log(`\n已撤銷：${target} 不能再鑄造，對方的網站按鑄造時會被合約拒絕。`);
  }
}

export function runMinterRoleScript(action: MinterRoleAction): void {
  run(action).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
