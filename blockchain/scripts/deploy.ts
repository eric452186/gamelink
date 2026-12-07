/**
 * GameLink 合約部署腳本：部署 GameLinkMembership 與 GameLinkCollectibles。
 *
 * 本機（建議）：
 *   終端機 1：npm run node
 *   終端機 2：npm run deploy:local
 * Sepolia（手動、選用；只能使用獨立測試錢包）：
 *   設定 blockchain/.env 後執行 npm run deploy:sepolia
 *
 * 環境變數：
 *   SEPOLIA_MINTER_ADDRESS  部署到 Sepolia 時要授予 MINTER_ROLE 的地址（只填地址，不填私鑰）。
 *                           只在 Sepolia 生效，因此寫在 blockchain/.env 也不會影響本機部署。
 *   MINTER_ADDRESS          任何網路都生效的臨時指定（例如命令列），優先於上一項。
 *                           兩者皆未設定時：本機（chainId 31337）使用 Hardhat 第 2 個預設帳戶（Account #1）；
 *                           Sepolia 改用部署者並顯示警告。
 *   DEPLOYMENTS_FILE        部署結果 JSON 的輸出路徑，預設 deployments/<network>.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import hre, { ethers } from "hardhat";

const LOCAL_CHAIN_ID = 31337n;
const SEPOLIA_CHAIN_ID = 11155111n;

// Hardhat 預設助記詞（`npm run node` 列出的 20 個帳戶，私鑰全世界公開），禁止用在任何非本機網路
const HARDHAT_PUBLIC_MNEMONIC = "test test test test test test test test test test test junk";
const hardhatAccountsRoot = ethers.HDNodeWallet.fromPhrase(HARDHAT_PUBLIC_MNEMONIC, undefined, "m/44'/60'/0'/0");
const PUBLIC_HARDHAT_ACCOUNTS = new Set(
  Array.from({ length: 20 }, (_, i) => hardhatAccountsRoot.deriveChild(i).address.toLowerCase()),
);

interface DeploymentRecord {
  network: string;
  chainId: number;
  membershipAddress: string;
  collectiblesAddress: string;
  admin: string;
  minter: string;
  deployedAt: string;
  /** 兩份合約中較早的部署區塊，可作為後端查詢事件的起始區塊（fromBlock） */
  blockNumber: number;
  membershipDeployTx: string;
  collectiblesDeployTx: string;
}

function resolveMinter(isLocal: boolean, signers: HardhatEthersSigner[], deployer: string): string {
  // SEPOLIA_MINTER_ADDRESS 只用於 Sepolia，避免本機部署把 MINTER_ROLE 給了測試網的 minter
  const generic = process.env.MINTER_ADDRESS?.trim();
  const sepoliaOnly = isLocal ? undefined : process.env.SEPOLIA_MINTER_ADDRESS?.trim();
  const fromEnv = generic || sepoliaOnly;
  const label = generic ? "MINTER_ADDRESS" : "SEPOLIA_MINTER_ADDRESS";
  if (fromEnv) {
    if (!ethers.isAddress(fromEnv) || ethers.getAddress(fromEnv) === ethers.ZeroAddress) {
      throw new Error(`${label} 不是有效的非零地址：${fromEnv}`);
    }
    return ethers.getAddress(fromEnv);
  }
  if (isLocal) {
    const second = signers[1];
    if (!second) {
      throw new Error("本機節點沒有第 2 個帳戶，請以 MINTER_ADDRESS 指定 minter 地址。");
    }
    return second.address;
  }
  console.warn(
    "\n[警告] 未設定 SEPOLIA_MINTER_ADDRESS：minter 暫時設為部署者（同時也是 admin）。\n" +
      "       建議另建一個獨立的測試錢包作為 minter，再由 admin 以 grantRole / revokeRole 調整。\n",
  );
  return deployer;
}

function printNextEnv(record: DeploymentRecord, isLocal: boolean, isDefaultLocalMinter: boolean): void {
  const networkConfig = hre.network.config;
  let rpcUrl: string;
  if (!isLocal) {
    rpcUrl = "<與 SEPOLIA_RPC_URL 相同（網址可能含 API key，請勿公開）>";
  } else if ("url" in networkConfig) {
    rpcUrl = networkConfig.url;
  } else {
    rpcUrl = "<in-process 網路沒有 RPC：請改用 npm run node + npm run deploy:local>";
  }

  console.log("\n# ===== 貼到 Next.js 專案根目錄的 .env.local（伺服器端設定，勿提交 Git）=====");
  console.log("NFT_MODE=chain");
  console.log(`CHAIN_ID=${record.chainId}`);
  console.log(`RPC_URL=${rpcUrl}`);
  console.log(`MEMBERSHIP_CONTRACT_ADDRESS=${record.membershipAddress}`);
  console.log(`COLLECTIBLES_CONTRACT_ADDRESS=${record.collectiblesAddress}`);
  console.log(`# MINTER_PRIVATE_KEY=<minter ${record.minter} 的私鑰，見下方提醒>`);
  console.log("# ==========================================================================");

  console.log(`\n提醒：Next.js 的 MINTER_PRIVATE_KEY 必須是 minter（${record.minter}）的私鑰，`);
  console.log("      只能放在伺服器端的 .env.local：不可加 NEXT_PUBLIC_ 前綴、不可提交 Git、不可出現在前端。");
  if (isDefaultLocalMinter) {
    console.log("      本機 Hardhat：minter 是預設的 Account #1，私鑰印在 `npm run node` 視窗的 Account #1 下方。");
    console.log("      這組 Hardhat 預設金鑰是全世界公開的測試金鑰，絕對不可用在 Sepolia、主網或任何有真實資產的網路。");
  } else if (isLocal) {
    console.log("      minter 是你以 MINTER_ADDRESS 指定的地址，請使用該「測試錢包」的私鑰。");
  } else {
    console.log("      minter 必須是獨立的測試錢包，並需要 Sepolia 測試 ETH 支付鑄造交易的 gas。");
  }
  if (isLocal) {
    console.log("注意：重新啟動 `npm run node` 會清空本機鏈，需要重新部署並更新上述地址；");
    console.log("      MetaMask 也可能需要「清除活動與 nonce 資料」才能再次送出交易。");
  }
}

async function main(): Promise<void> {
  const networkName = hre.network.name;
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== LOCAL_CHAIN_ID && chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(
      `拒絕部署：chainId ${chainId} 不是本機 Hardhat（31337）或 Sepolia（11155111）。本專題不部署到主網或其他網路。`,
    );
  }
  const isLocal = chainId === LOCAL_CHAIN_ID;

  if (networkName === "hardhat") {
    console.warn(
      "[注意] 目前是 Hardhat 內建的暫時網路（in-process），腳本結束後合約即消失，只適合檢查腳本本身。\n" +
        "       要給 Next.js 使用，請先 `npm run node`，再執行 `npm run deploy:local`。\n",
    );
  }

  const signers = await ethers.getSigners();
  const deployer = signers[0];
  if (!deployer) {
    throw new Error("找不到部署帳戶。");
  }
  const admin = deployer.address;
  const minter = resolveMinter(isLocal, signers, admin);
  const isDefaultLocalMinter = isLocal && signers[1]?.address === minter;

  if (!isLocal) {
    for (const [label, address] of [
      ["部署者（SEPOLIA_DEPLOYER_PRIVATE_KEY）", admin],
      ["minter（SEPOLIA_MINTER_ADDRESS）", minter],
    ] as const) {
      if (PUBLIC_HARDHAT_ACCOUNTS.has(address.toLowerCase())) {
        throw new Error(`拒絕部署：${label} ${address} 是 Hardhat 公開的預設測試帳戶，私鑰人人皆知，不可用在 ${networkName}。`);
      }
    }
  }

  const balance = await ethers.provider.getBalance(admin);
  console.log(`網路：${networkName}（chainId ${chainId}）`);
  console.log(`部署者 / admin：${admin}（餘額 ${ethers.formatEther(balance)} ETH）`);
  console.log(`minter：${minter}`);
  if (balance === 0n) {
    throw new Error("部署者餘額為 0，無法支付 gas。Sepolia 請先到水龍頭（faucet）領取測試 ETH。");
  }

  console.log("\n部署 GameLinkMembership ...");
  const membership = await ethers.deployContract("GameLinkMembership", [admin, minter]);
  await membership.waitForDeployment();
  const membershipReceipt = await membership.deploymentTransaction()?.wait();

  console.log("部署 GameLinkCollectibles ...");
  const collectibles = await ethers.deployContract("GameLinkCollectibles", [admin, minter]);
  await collectibles.waitForDeployment();
  const collectiblesReceipt = await collectibles.deploymentTransaction()?.wait();

  if (!membershipReceipt || !collectiblesReceipt) {
    throw new Error("無法取得部署交易收據。");
  }

  // 部署後自我檢查：角色是否正確授予
  const MINTER_ROLE = await membership.MINTER_ROLE();
  const DEFAULT_ADMIN_ROLE = await membership.DEFAULT_ADMIN_ROLE();
  for (const [label, contract] of [
    ["GameLinkMembership", membership],
    ["GameLinkCollectibles", collectibles],
  ] as const) {
    const rolesOk = (await contract.hasRole(DEFAULT_ADMIN_ROLE, admin)) && (await contract.hasRole(MINTER_ROLE, minter));
    if (!rolesOk) {
      throw new Error(`${label} 部署後角色檢查失敗。`);
    }
  }

  const record: DeploymentRecord = {
    network: networkName,
    chainId: Number(chainId),
    membershipAddress: await membership.getAddress(),
    collectiblesAddress: await collectibles.getAddress(),
    admin,
    minter,
    deployedAt: new Date().toISOString(),
    blockNumber: Math.min(membershipReceipt.blockNumber, collectiblesReceipt.blockNumber),
    membershipDeployTx: membershipReceipt.hash,
    collectiblesDeployTx: collectiblesReceipt.hash,
  };

  const outFile = path.resolve(
    process.env.DEPLOYMENTS_FILE?.trim() || path.join(hre.config.paths.root, "deployments", `${networkName}.json`),
  );
  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(record, null, 2)}\n`, "utf8");

  console.log(`\nGameLinkMembership   ：${record.membershipAddress}`);
  console.log(`GameLinkCollectibles ：${record.collectiblesAddress}`);
  console.log(`部署區塊：${record.blockNumber}`);
  console.log(`部署結果已寫入：${outFile}`);
  if (chainId === SEPOLIA_CHAIN_ID) {
    console.log(`Etherscan：https://sepolia.etherscan.io/address/${record.membershipAddress}`);
    console.log(`Etherscan：https://sepolia.etherscan.io/address/${record.collectiblesAddress}`);
  }

  printNextEnv(record, isLocal, isDefaultLocalMinter);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
