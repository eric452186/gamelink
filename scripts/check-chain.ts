import fs from "node:fs";
import path from "node:path";
import { Contract, FetchRequest, HDNodeWallet, JsonRpcProvider, Network, Wallet, formatEther, getAddress, hexlify, isAddress, randomBytes } from "ethers";
import { chainNameOf, getAppOrigin, getChainConfig, getMinterPrivateKey, getNftMode } from "@/lib/config";
import { GAMELINK_NFT_ABI } from "@/lib/nft/abi";

/**
 * 鏈上模式設定健康檢查（唯讀：不送出交易、不顯示任何私鑰）。上台前建議執行一次。
 *
 *   npm run nft:check-chain                                 # 檢查目前生效的設定（.env.local）
 *   npm run nft:check-chain -- --env .env.sepolia.local     # 只檢查某個設定檔，不切換
 *
 * 檢查：RPC 與 chainId、minter（不可是 Hardhat 公開帳戶，除非本機鏈）、兩個合約的程式碼與 MINTER_ROLE、
 * minter 餘額、事件查詢範圍、metadata 與圖片是否讀得到，以及 Sepolia 建議設定。
 */

const HARDHAT_PUBLIC_MNEMONIC = "test test test test test test test test test test test junk";
/** 一次鑄造的保守 gas 估計（與 blockchain/scripts/sepolia-preflight.ts 相同；Sepolia 實測 1,022,913，本機 214,170） */
const MINT_GAS = BigInt(1_100_000);

type State = "ok" | "warn" | "fail";
const ICON: Record<State, string> = { ok: "✔", warn: "⚠", fail: "✖" };
const results: State[] = [];
function report(state: State, text: string): void {
  results.push(state);
  console.log(`${ICON[state]} ${text}`);
}

/** 與 scripts/_env.ts 相同的載入順序；加上 --env 時只載入指定檔案。 */
function loadEnvFiles(): string {
  const i = process.argv.indexOf("--env");
  if (i >= 0) {
    const file = path.resolve(process.cwd(), process.argv[i + 1] ?? "");
    if (!process.argv[i + 1] || !fs.existsSync(file)) {
      console.error(`✖ 找不到設定檔：${process.argv[i + 1] ?? "（未指定）"}`);
      process.exit(1);
    }
    process.loadEnvFile(file);
    return path.relative(process.cwd(), file);
  }
  const loaded: string[] = [];
  for (const name of [".env.local", ".env"]) {
    const file = path.join(process.cwd(), name);
    if (fs.existsSync(file)) {
      process.loadEnvFile(file);
      loaded.push(name);
    }
  }
  return loaded.length ? loaded.join(" + ") : "（沒有 .env.local，使用預設值）";
}

/** 只顯示主機名稱：RPC 網址的路徑可能含 API key */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "（無法解析的網址）";
  }
}

function publicHardhatAddresses(): Set<string> {
  const root = HDNodeWallet.fromPhrase(HARDHAT_PUBLIC_MNEMONIC, undefined, "m/44'/60'/0'/0");
  return new Set(Array.from({ length: 20 }, (_, i) => root.deriveChild(i).address.toLowerCase()));
}

const fetchWithTimeout = (url: string) => fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });

async function checkChain(provider: JsonRpcProvider): Promise<void> {
  const c = getChainConfig();
  const isLocal = c.chainId === 31337;

  // 1. RPC 與 chainId
  try {
    const actual = Number(BigInt(await provider.send("eth_chainId", [])));
    if (actual !== c.chainId) {
      report("fail", `RPC 節點的 chainId 是 ${actual}，與 CHAIN_ID ${c.chainId} 不符`);
      return;
    }
    report("ok", `RPC 連線正常（chainId ${actual}）`);
  } catch {
    report("fail", isLocal ? "連不上本機鏈：請先執行 npm run chain:node" : "連不上 RPC：請確認網路，或在設定檔更換 RPC_URL");
    return;
  }

  // 2. minter（只顯示由私鑰算出的地址）
  let minter: string | null = null;
  const rawKey = getMinterPrivateKey();
  if (!rawKey) {
    report("fail", "MINTER_PRIVATE_KEY 尚未設定");
  } else {
    try {
      minter = new Wallet(rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`).address;
    } catch {
      report("fail", "MINTER_PRIVATE_KEY 格式不正確（內容不顯示；應為 64 個十六進位字元）");
    }
    if (minter) {
      const isPublic = publicHardhatAddresses().has(minter.toLowerCase());
      if (isPublic && !isLocal) report("fail", `minter ${minter} 是 Hardhat 公開帳戶，私鑰人人皆知，不可用在 ${chainNameOf(c.chainId)}`);
      else report("ok", `minter 地址：${minter}${isPublic ? "（Hardhat 公開測試帳戶，只限本機鏈）" : ""}`);
    }
  }

  // 3. 合約程式碼與角色
  let membership: Contract | null = null;
  for (const [label, address] of [
    ["會員卡合約", c.membershipAddress],
    ["收藏品合約", c.collectiblesAddress],
  ] as const) {
    if (!isAddress(address)) {
      report("fail", `${label}地址未設定或格式錯誤`);
      continue;
    }
    const code = await provider.getCode(address);
    if (!code || code === "0x") {
      report("fail", `${label} ${address} 上沒有合約${isLocal ? "（本機鏈重新啟動過？請重新 npm run chain:deploy）" : ""}`);
      continue;
    }
    const contract = new Contract(address, GAMELINK_NFT_ABI, provider);
    const [name, symbol, minted, role] = await Promise.all([contract.name(), contract.symbol(), contract.totalMinted(), contract.MINTER_ROLE()]);
    const hasRole = minter ? Boolean(await contract.hasRole(role, minter)) : false;
    report(hasRole ? "ok" : "fail", `${label} ${getAddress(address)}：${name}（${symbol}），已鑄造 ${minted} 枚；minter ${hasRole ? "有" : "沒有"} MINTER_ROLE`);
    if (label === "會員卡合約") membership = contract;
  }

  // 4. minter 餘額（gas 由 minter 支付）
  if (minter) {
    const balance = await provider.getBalance(minter);
    const fee = await provider.getFeeData();
    const maxFee = fee.maxFeePerGas ?? fee.gasPrice ?? BigInt(0);
    const perMint = MINT_GAS * maxFee;
    const mints = perMint > BigInt(0) ? balance / perMint : BigInt(0);
    const state: State = balance === BigInt(0) ? "fail" : !isLocal && mints < BigInt(5) ? "warn" : "ok";
    report(state, `minter 餘額 ${formatEther(balance)} ETH${isLocal ? "" : `，以目前費率約可鑄造 ${mints} 次`}`);
  }

  // 5. 事件查詢範圍（「核對」補記交易雜湊時使用）
  if (membership) {
    try {
      await membership.queryFilter(membership.filters.ClaimMinted(hexlify(randomBytes(32))), c.fromBlock, "latest");
      report("ok", `事件查詢正常（從區塊 ${c.fromBlock} 起）`);
    } catch {
      report("warn", `RPC 拒絕從區塊 ${c.fromBlock} 起的事件查詢：請把 NFT_FROM_BLOCK 設為部署區塊`);
    }
  }

  // 6. Sepolia 建議設定
  if (!isLocal) {
    if (!c.explorerBaseUrl) report("warn", "未設定 EXPLORER_BASE_URL：已確認的 NFT 不會連到區塊瀏覽器");
    if (c.fromBlock === 0) report("warn", "NFT_FROM_BLOCK 是 0：請設為部署區塊（blockchain/deployments/sepolia.json 的 blockNumber）");
    if (c.receiptTimeoutMs < 60_000) report("warn", `MINT_RECEIPT_TIMEOUT_MS 為 ${c.receiptTimeoutMs}：Sepolia 約 12 秒一個區塊，建議 90000`);
  }
}

/** tokenURI 指向的 metadata 與圖片是否讀得到 */
async function checkMetadata(): Promise<void> {
  const c = getChainConfig();
  const url = `${c.metadataBaseUrl}/membership-card.json`;
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(c.metadataBaseUrl);
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      report(local ? "warn" : "fail", `metadata ${url} 回應 HTTP ${res.status}`);
    } else {
      const meta = (await res.json()) as { name?: unknown; image?: unknown };
      if (typeof meta.name !== "string" || typeof meta.image !== "string") {
        report("fail", `metadata ${url} 缺少 name 或 image`);
      } else {
        const img = await fetchWithTimeout(meta.image).catch(() => null);
        report(img?.ok ? "ok" : "fail", `metadata 可讀取（${meta.name}）；圖片 ${meta.image} ${img?.ok ? "可讀取" : `讀取失敗${img ? `（HTTP ${img.status}）` : ""}`}`);
      }
    }
  } catch {
    report(local ? "warn" : "fail", local ? `讀不到 ${url}（網站尚未啟動時是正常的）` : `讀不到 ${url}`);
  }
  if (c.chainId !== 31337 && local) report("warn", "tokenURI 會指向 localhost：只有這台電腦看得到圖片，Etherscan 等外部網站看不到");
}

async function main(): Promise<void> {
  const source = loadEnvFiles();
  console.log(`設定來源：${source}`);
  if (getNftMode() !== "chain") {
    console.log("NFT 模式：模擬（NFT_MODE=mock）。不會連線區塊鏈，也不需要合約或金鑰。");
    return;
  }
  const c = getChainConfig();
  console.log(`NFT 模式：鏈上（${chainNameOf(c.chainId)}，chain ID ${c.chainId}）`);
  console.log(`RPC 主機：${hostOf(c.rpcUrl)}；網站：${getAppOrigin()}`);
  console.log(`metadata：${c.metadataBaseUrl}`);
  console.log(`區塊瀏覽器：${c.explorerBaseUrl ?? "（無）"}；NFT_FROM_BLOCK：${c.fromBlock}；收據等待上限：${c.receiptTimeoutMs} ms\n`);

  const request = new FetchRequest(c.rpcUrl);
  request.timeout = 15_000;
  const provider = new JsonRpcProvider(request, Network.from(c.chainId), { staticNetwork: true, cacheTimeout: -1 });
  try {
    await checkChain(provider);
  } finally {
    provider.destroy();
  }
  await checkMetadata();

  const fails = results.filter((s) => s === "fail").length;
  const warns = results.filter((s) => s === "warn").length;
  if (fails) {
    console.log(`\n✖ 有 ${fails} 項需要修正${warns ? `、${warns} 項提醒` : ""}。`);
    process.exitCode = 1;
  } else {
    console.log(`\n✔ 鏈上設定可用${warns ? `（${warns} 項提醒）` : ""}。`);
  }
}

main().catch((e: unknown) => {
  const message = e instanceof Error ? e.message : String(e);
  console.error(`✖ ${message.replace(/https?:\/\/[^\s"']+/g, "[RPC]")}`);
  process.exit(1);
});
