import path from "node:path";

import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";
import type { HardhatUserConfig } from "hardhat/config";
import type { HttpNetworkUserConfig } from "hardhat/types";

// 讀取 blockchain/.env（若存在；只可放測試用設定，切勿提交）。
// 命令列 / shell 已設定的環境變數優先，不會被 .env 覆蓋。
dotenv.config({ path: path.join(__dirname, ".env"), quiet: true });

const LOCAL_CHAIN_ID = 31337;
const SEPOLIA_CHAIN_ID = 11155111;

// 本機節點 RPC：預設為 `npm run node` 啟動的 http://127.0.0.1:8545
const localRpcUrl = process.env.LOCAL_RPC_URL?.trim() || "http://127.0.0.1:8545";

// Sepolia 只有在「兩個」環境變數都存在時才會加入；這裡只能放獨立測試錢包的私鑰。
const sepoliaRpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
const sepoliaDeployerKeyRaw = process.env.SEPOLIA_DEPLOYER_PRIVATE_KEY?.trim();
// MetaMask 匯出的私鑰不含 0x，這裡自動補上
const sepoliaDeployerKey = sepoliaDeployerKeyRaw
  ? sepoliaDeployerKeyRaw.startsWith("0x")
    ? sepoliaDeployerKeyRaw
    : `0x${sepoliaDeployerKeyRaw}`
  : undefined;
const sepoliaKeyValid = sepoliaDeployerKey !== undefined && /^0x[0-9a-fA-F]{64}$/.test(sepoliaDeployerKey);
const wantsSepolia = process.argv.includes("sepolia") || process.env.HARDHAT_NETWORK === "sepolia";

const sepolia: HttpNetworkUserConfig | undefined =
  sepoliaRpcUrl && sepoliaKeyValid
    ? {
        url: sepoliaRpcUrl,
        chainId: SEPOLIA_CHAIN_ID,
        accounts: [sepoliaDeployerKey],
      }
    : undefined;

if (!sepolia && wantsSepolia) {
  console.warn(
    sepoliaDeployerKey && !sepoliaKeyValid
      ? // 不顯示私鑰內容，只說明格式問題
        "[GameLink] SEPOLIA_DEPLOYER_PRIVATE_KEY 格式不正確（應為 64 個十六進位字元，可含 0x 前綴；請確認沒有多貼空白、引號或其他文字），因此沒有 sepolia 網路（HH100）。"
      : "[GameLink] 未同時設定 SEPOLIA_RPC_URL 與 SEPOLIA_DEPLOYER_PRIVATE_KEY，因此沒有 sepolia 網路（HH100）。" +
          "請參考 blockchain/README.md 的「Sepolia 部署」。",
  );
}

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.28",
    settings: {
      evmVersion: "cancun",
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    hardhat: { chainId: LOCAL_CHAIN_ID },
    localhost: { url: localRpcUrl, chainId: LOCAL_CHAIN_ID },
    ...(sepolia ? { sepolia } : {}),
  },
  // 需要 gas 報表時：REPORT_GAS=true npm test
  gasReporter: { enabled: process.env.REPORT_GAS === "true" },
};

export default config;
