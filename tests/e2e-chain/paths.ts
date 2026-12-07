import os from "node:os";
import path from "node:path";

/** 鏈上 E2E 伺服器把本機鏈資訊（RPC、合約地址）寫在這裡，測試據此直接向節點核對。 */
export const CHAIN_E2E_PORT = Number(process.env.E2E_CHAIN_PORT ?? 3211);
export const CHAIN_E2E_INFO_FILE = path.join(os.tmpdir(), "gamelink-e2e", `chain-e2e-info-${CHAIN_E2E_PORT}.json`);

export interface ChainE2EInfo {
  rpcUrl: string;
  chainId: number;
  membership: string;
  collectibles: string;
  origin: string;
}
