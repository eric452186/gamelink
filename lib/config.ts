import path from "node:path";

/**
 * 伺服器端設定（只讀取環境變數，不含任何前端可見的秘密）。
 * 注意：不要把這裡的值以 NEXT_PUBLIC_ 前綴暴露給前端；
 * 前端需要的非秘密設定一律經由 getPublicNftConfig() 由 Server Component 傳入。
 */

export type NftMode = "mock" | "chain";

export function getNftMode(): NftMode {
  return process.env.NFT_MODE?.trim().toLowerCase() === "chain" ? "chain" : "mock";
}

export function getDatabasePath(): string {
  const raw = process.env.DATABASE_PATH?.trim() || "data/gamelink.sqlite";
  if (raw === ":memory:") return raw;
  const resolved = path.isAbsolute(raw) ? raw : path.join(/*turbopackIgnore: true*/ process.cwd(), raw);
  const publicDir = path.join(/*turbopackIgnore: true*/ process.cwd(), "public");
  const rel = path.relative(publicDir, resolved);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    throw new Error("DATABASE_PATH 不可位於 public/ 目錄內，避免資料庫被公開下載。");
  }
  return resolved;
}

export function getAppOrigin(): string {
  return (process.env.APP_ORIGIN?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

export function showDemoCredentials(): boolean {
  const v = process.env.SHOW_DEMO_CREDENTIALS?.trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return process.env.NODE_ENV !== "production";
}

export interface ChainConfig {
  chainId: number;
  rpcUrl: string;
  membershipAddress: string;
  collectiblesAddress: string;
  metadataBaseUrl: string;
  explorerBaseUrl: string | null;
  /** 查詢 ClaimMinted 事件的起始區塊（部署區塊；本機 0 即可，測試網 RPC 常限制查詢範圍） */
  fromBlock: number;
  /** 送出交易後等待收據的時間上限（毫秒）；逾時維持 PENDING，可稍後核對 */
  receiptTimeoutMs: number;
}

function intEnv(name: string, fallback: number, min = 0): number {
  const n = Number.parseInt(process.env[name]?.trim() ?? "", 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

/** 只回傳非秘密設定；minter 私鑰另由 getMinterPrivateKey() 在伺服器端讀取。 */
export function getChainConfig(): ChainConfig {
  const chainId = Number.parseInt(process.env.CHAIN_ID?.trim() || "31337", 10);
  return {
    chainId: Number.isFinite(chainId) ? chainId : 31337,
    rpcUrl: process.env.RPC_URL?.trim() || "http://127.0.0.1:8545",
    membershipAddress: process.env.MEMBERSHIP_CONTRACT_ADDRESS?.trim() || "",
    collectiblesAddress: process.env.COLLECTIBLES_CONTRACT_ADDRESS?.trim() || "",
    metadataBaseUrl: (process.env.NFT_METADATA_BASE_URL?.trim() || `${getAppOrigin()}/api/nft/metadata`).replace(/\/+$/, ""),
    explorerBaseUrl: process.env.EXPLORER_BASE_URL?.trim().replace(/\/+$/, "") || null,
    fromBlock: intEnv("NFT_FROM_BLOCK", 0),
    receiptTimeoutMs: intEnv("MINT_RECEIPT_TIMEOUT_MS", 20_000, 1_000),
  };
}

export function getMinterPrivateKey(): string {
  return process.env.MINTER_PRIVATE_KEY?.trim() || "";
}

export interface PublicNftConfig {
  mode: NftMode;
  chainId: number | null;
  chainName: string | null;
  membershipAddress: string | null;
  collectiblesAddress: string | null;
  explorerBaseUrl: string | null;
  rpcUrlForWallet: string | null;
  configured: boolean;
}

export function chainNameOf(chainId: number): string {
  if (chainId === 31337) return "本機 Hardhat";
  if (chainId === 11155111) return "Sepolia 測試網";
  return "EVM 鏈";
}

/** 可以安全傳給瀏覽器的 NFT 設定（不含私鑰）。 */
export function getPublicNftConfig(): PublicNftConfig {
  const mode = getNftMode();
  if (mode === "mock") {
    return {
      mode,
      chainId: null,
      chainName: null,
      membershipAddress: null,
      collectiblesAddress: null,
      explorerBaseUrl: null,
      rpcUrlForWallet: null,
      configured: false,
    };
  }
  const c = getChainConfig();
  return {
    mode,
    chainId: c.chainId,
    chainName: chainNameOf(c.chainId),
    membershipAddress: c.membershipAddress || null,
    collectiblesAddress: c.collectiblesAddress || null,
    explorerBaseUrl: c.explorerBaseUrl,
    // 只有本機鏈需要讓錢包新增網路；測試網由錢包內建
    rpcUrlForWallet: c.chainId === 31337 ? c.rpcUrl : null,
    configured: Boolean(c.membershipAddress && c.collectiblesAddress && getMinterPrivateKey()),
  };
}
