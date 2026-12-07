import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { Contract, ContractFactory, HDNodeWallet, JsonRpcProvider, Network, type InterfaceAbi } from "ethers";

/**
 * 鏈上整合測試用的本機 Hardhat 節點：每次在隨機的空閒埠啟動、測試結束後關閉。
 * 使用 Hardhat 公開的預設助記詞——這些帳戶是公開且不安全的，只能用在本機測試鏈，
 * 絕不可用於任何有真實資金的網路。
 */
export const HARDHAT_PUBLIC_MNEMONIC = "test test test test test test test test test test test junk";
export const LOCAL_CHAIN_ID = 31337;

const chainDir = path.join(process.cwd(), "blockchain");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function hardhatAccount(index: number, provider?: JsonRpcProvider): HDNodeWallet {
  const wallet = HDNodeWallet.fromPhrase(HARDHAT_PUBLIC_MNEMONIC, undefined, `m/44'/60'/0'/0/${index}`);
  return provider ? wallet.connect(provider) : wallet;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

export interface LocalChain {
  url: string;
  provider: JsonRpcProvider;
  stop(): Promise<void>;
}

/** 啟動本機 Hardhat 節點（預設隨機空閒埠，不會和 npm run chain:node 的 8545 衝突）。 */
export async function startHardhatNode(opts: { port?: number; log?: (line: string) => void } = {}): Promise<LocalChain> {
  const cli = path.join(chainDir, "node_modules", "hardhat", "internal", "cli", "cli.js");
  if (!fs.existsSync(cli)) throw new Error("找不到 blockchain/node_modules/hardhat：請先執行 npm run chain:install");
  const port = opts.port ?? (await freePort());
  const proc: ChildProcess = spawn(process.execPath, [cli, "node", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: chainDir,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, HARDHAT_DISABLE_TELEMETRY_PROMPT: "true" },
  });
  let log = "";
  const keep = (chunk: Buffer) => {
    log = (log + chunk.toString()).slice(-4000);
  };
  proc.stdout?.on("data", keep);
  proc.stderr?.on("data", keep);

  const url = `http://127.0.0.1:${port}`;
  // cacheTimeout -1：關閉 ethers 對相同 RPC 請求的短暫快取（否則連續送交易可能拿到過期的 nonce）
  const provider = new JsonRpcProvider(url, Network.from(LOCAL_CHAIN_ID), { staticNetwork: true, cacheTimeout: -1 });
  provider.pollingInterval = 100;
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (proc.exitCode !== null) throw new Error(`Hardhat 節點已結束（exit ${proc.exitCode}）：\n${log}`);
    try {
      const id = Number(BigInt(await provider.send("eth_chainId", [])));
      if (id !== LOCAL_CHAIN_ID) throw new Error(`節點 chainId ${id} 不是 ${LOCAL_CHAIN_ID}`);
      break;
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("節點 chainId")) throw e;
    }
    if (Date.now() > deadline) {
      proc.kill("SIGKILL");
      throw new Error(`Hardhat 節點在時限內沒有啟動：\n${log}`);
    }
    await sleep(300);
  }

  return {
    url,
    provider,
    async stop() {
      provider.destroy();
      if (proc.exitCode !== null) return;
      const exited = new Promise<void>((resolve) => proc.once("exit", () => resolve()));
      proc.kill("SIGTERM");
      await Promise.race([exited, sleep(5_000)]);
      if (proc.exitCode === null) proc.kill("SIGKILL");
    },
  };
}

function artifact(name: "GameLinkMembership" | "GameLinkCollectibles"): { abi: InterfaceAbi; bytecode: string } {
  const file = path.join(chainDir, "artifacts", "contracts", `${name}.sol`, `${name}.json`);
  if (!fs.existsSync(file)) throw new Error("找不到合約編譯結果：請先執行 npm run chain:compile");
  return JSON.parse(fs.readFileSync(file, "utf8")) as { abi: InterfaceAbi; bytecode: string };
}

/** 以帳戶 #0 為 admin、帳戶 #1 為 minter 部署兩個合約（與 blockchain/scripts/deploy.ts 相同的角色配置）。 */
export async function deployGameLink(provider: JsonRpcProvider): Promise<{ membership: Contract; collectibles: Contract }> {
  const admin = hardhatAccount(0, provider);
  const minter = hardhatAccount(1, provider);
  const deploy = async (name: "GameLinkMembership" | "GameLinkCollectibles") => {
    const a = artifact(name);
    const contract = await new ContractFactory(a.abi, a.bytecode, admin).deploy(admin.address, minter.address);
    await contract.waitForDeployment();
    return new Contract(await contract.getAddress(), a.abi, admin);
  };
  const membership = await deploy("GameLinkMembership");
  const collectibles = await deploy("GameLinkCollectibles");
  return { membership, collectibles };
}
