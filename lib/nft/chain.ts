import "server-only";
import {
  Contract,
  FetchRequest,
  JsonRpcProvider,
  Network,
  Transaction,
  Wallet,
  getAddress,
  isAddress,
  type TransactionReceipt,
  type TransactionRequest,
} from "ethers";
import { getChainConfig, getMinterPrivateKey, getNftMode, type ChainConfig } from "@/lib/config";
import type { AssetKind } from "@/lib/domain/catalog";
import { AppError } from "@/lib/errors";
import { GAMELINK_NFT_ABI, REVERT_MESSAGE } from "./abi";

/**
 * 伺服器端的鏈上存取（只在 NFT_MODE=chain 使用）。
 * - minter 私鑰只從伺服器環境變數讀取，絕不回傳給前端或寫入 log。
 * - 所有送出交易的動作都經過 runMintExclusive() 序列化，避免 nonce 衝突。
 * - 「已上鏈確認」只依據節點回傳的收據、事件與 ownerOf 判斷，不採信前端提供的任何交易資料。
 */

export type NftContractKind = "MEMBERSHIP" | "COLLECTIBLES";

export function contractKindOf(kind: AssetKind): NftContractKind {
  return kind === "MEMBERSHIP" ? "MEMBERSHIP" : "COLLECTIBLES";
}

export interface ChainContext {
  chainId: number;
  config: ChainConfig;
  provider: JsonRpcProvider;
  minter: Wallet;
  minterAddress: string;
  addresses: Record<NftContractKind, string>;
  contracts: Record<NftContractKind, Contract>;
}

type ChainCache = { key: string; ctx: ChainContext; ready?: Promise<void> };
const g = globalThis as unknown as { __gamelinkChain?: ChainCache; __gamelinkMintQueue?: Promise<unknown> };

export class MintRejectedError extends AppError {
  constructor(
    message: string,
    public readonly revertName: string | null,
    public readonly revertArgs: unknown[] = [],
  ) {
    super(409, "MINT_REJECTED", message);
    this.name = "MintRejectedError";
  }
}

/** 取得鏈上連線（依設定快取）；設定不完整時丟出可讀的錯誤，不洩漏 RPC 網址或金鑰。 */
export function getChainContext(): ChainContext {
  if (getNftMode() !== "chain") {
    throw new AppError(409, "NFT_MOCK_MODE", "目前為模擬模式（NFT_MODE=mock），不會送出鏈上交易。");
  }
  const config = getChainConfig();
  if (!isAddress(config.membershipAddress) || !isAddress(config.collectiblesAddress)) {
    throw new AppError(503, "CHAIN_NOT_CONFIGURED", "鏈上模式設定不完整：請設定 MEMBERSHIP_CONTRACT_ADDRESS 與 COLLECTIBLES_CONTRACT_ADDRESS。");
  }
  const rawKey = getMinterPrivateKey();
  if (!rawKey) {
    throw new AppError(503, "CHAIN_NOT_CONFIGURED", "鏈上模式設定不完整：伺服器端尚未設定 MINTER_PRIVATE_KEY（只能是獨立測試錢包）。");
  }
  let signerWallet: Wallet;
  try {
    signerWallet = new Wallet(rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`);
  } catch {
    throw new AppError(503, "CHAIN_NOT_CONFIGURED", "MINTER_PRIVATE_KEY 格式錯誤。");
  }
  const addresses: Record<NftContractKind, string> = {
    MEMBERSHIP: getAddress(config.membershipAddress),
    COLLECTIBLES: getAddress(config.collectiblesAddress),
  };
  const key = [config.rpcUrl, config.chainId, addresses.MEMBERSHIP, addresses.COLLECTIBLES, signerWallet.address, config.fromBlock].join("|");
  if (g.__gamelinkChain?.key === key) return g.__gamelinkChain.ctx;

  const request = new FetchRequest(config.rpcUrl);
  request.timeout = 15_000;
  // cacheTimeout -1：關閉 ethers 對相同請求約 250ms 的快取，避免連續鑄造時讀到過期的 pending nonce 或收據
  const provider = new JsonRpcProvider(request, Network.from(config.chainId), { staticNetwork: true, cacheTimeout: -1 });
  const minter = signerWallet.connect(provider);
  const ctx: ChainContext = {
    chainId: config.chainId,
    config,
    provider,
    minter,
    minterAddress: minter.address,
    addresses,
    contracts: {
      MEMBERSHIP: new Contract(addresses.MEMBERSHIP, GAMELINK_NFT_ABI, minter),
      COLLECTIBLES: new Contract(addresses.COLLECTIBLES, GAMELINK_NFT_ABI, minter),
    },
  };
  g.__gamelinkChain = { key, ctx };
  return ctx;
}

/** 確認 RPC 可連線、chainId 與設定一致、兩個合約地址上確實有程式碼（每組設定只檢查一次，失敗可重試）。 */
export function ensureChainReady(ctx: ChainContext): Promise<void> {
  const cache = g.__gamelinkChain;
  if (cache?.ctx === ctx && cache.ready) return cache.ready;
  const ready = (async () => {
    let raw: string;
    try {
      raw = await ctx.provider.send("eth_chainId", []);
    } catch {
      throw new AppError(503, "CHAIN_UNAVAILABLE", "無法連線到區塊鏈節點（RPC_URL）。本機展示請先執行 npm run chain:node 並部署合約。");
    }
    const actual = Number(BigInt(raw));
    if (actual !== ctx.chainId) {
      throw new AppError(503, "CHAIN_MISMATCH", `RPC 節點的 chainId（${actual}）與設定的 CHAIN_ID（${ctx.chainId}）不符。`);
    }
    for (const kind of ["MEMBERSHIP", "COLLECTIBLES"] as const) {
      const code = await ctx.provider.getCode(ctx.addresses[kind]);
      if (!code || code === "0x") {
        throw new AppError(503, "CONTRACT_NOT_FOUND", `${kind === "MEMBERSHIP" ? "會員卡" : "收藏品"}合約地址上沒有合約（本機鏈重新啟動後需重新部署並更新 .env.local）。`);
      }
    }
  })();
  if (cache?.ctx === ctx) {
    cache.ready = ready;
    ready.catch(() => {
      if (cache.ready === ready) cache.ready = undefined;
    });
  }
  return ready;
}

/** 單一序列化 worker：同一個 Node 程序內的鑄造／核對依序執行（避免 minter nonce 衝突）。 */
export function runMintExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const prev = g.__gamelinkMintQueue ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g.__gamelinkMintQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** 錯誤訊息只保留簡短說明，並移除可能含 API key 的網址。 */
export function safeErrorMessage(e: unknown, fallback = "鏈上操作失敗"): string {
  const err = e as { shortMessage?: unknown; message?: unknown };
  const raw = typeof err?.shortMessage === "string" ? err.shortMessage : typeof err?.message === "string" ? err.message : fallback;
  return raw.replace(/https?:\/\/\S+/g, "[RPC]").slice(0, 200);
}

/** 解析合約 revert（staticCall 時 ethers 會放在 error.revert；送交易失敗時需自行 parseError） */
export function decodeRevert(contract: Contract, e: unknown): { name: string; args: unknown[] } | null {
  const err = e as { revert?: { name?: string; args?: ArrayLike<unknown> } | null; data?: unknown; info?: { error?: { data?: unknown } } };
  if (err?.revert?.name) return { name: err.revert.name, args: Array.from(err.revert.args ?? []) };
  const candidates = [err?.data, err?.info?.error?.data];
  for (const data of candidates) {
    if (typeof data === "string" && data.length >= 10) {
      try {
        const parsed = contract.interface.parseError(data);
        if (parsed) return { name: parsed.name, args: Array.from(parsed.args) };
      } catch {
        // 不是本合約的錯誤
      }
    }
  }
  return null;
}

/** 送出前以 staticCall 預檢（不花 gas），把合約錯誤轉成可讀訊息。 */
export async function preflightMint(ctx: ChainContext, kind: NftContractKind, claimId: string, to: string, uri: string): Promise<void> {
  const contract = ctx.contracts[kind];
  try {
    await contract.mint.staticCall(claimId, to, uri);
  } catch (e) {
    const revert = decodeRevert(contract, e);
    if (revert) {
      throw new MintRejectedError(REVERT_MESSAGE[revert.name] ?? `合約拒絕鑄造（${revert.name}）。`, revert.name, revert.args);
    }
    throw new AppError(503, "CHAIN_UNAVAILABLE", `鑄造預檢失敗：${safeErrorMessage(e)}`);
  }
}

/** 先簽好交易並算出雜湊（尚未廣播），讓呼叫端先把 PENDING＋tx hash 寫進資料庫。 */
export async function signMintTransaction(
  ctx: ChainContext,
  kind: NftContractKind,
  claimId: string,
  to: string,
  uri: string,
): Promise<{ signed: string; hash: string }> {
  const contract = ctx.contracts[kind];
  const data = contract.interface.encodeFunctionData("mint", [claimId, to, uri]);
  const nonce = await ctx.provider.getTransactionCount(ctx.minterAddress, "pending");
  const populated = await ctx.minter.populateTransaction({ to: ctx.addresses[kind], data, nonce, chainId: BigInt(ctx.chainId) });
  const signed = await ctx.minter.signTransaction(populated as TransactionRequest);
  const hash = Transaction.from(signed).hash;
  if (!hash) throw new AppError(500, "SIGN_FAILED", "無法計算交易雜湊");
  return { signed, hash };
}

export type BroadcastResult = { state: "SENT" } | { state: "REJECTED"; reason: string } | { state: "UNKNOWN"; reason: string };

/** 廣播已簽交易。失敗時向節點查詢該雜湊，區分「確定被拒」與「狀態未知」（未知時不可盲目重送）。 */
export async function broadcastSigned(ctx: ChainContext, signed: string, hash: string): Promise<BroadcastResult> {
  try {
    await ctx.provider.broadcastTransaction(signed);
    return { state: "SENT" };
  } catch (e) {
    const reason = safeErrorMessage(e, "交易送出失敗");
    try {
      const tx = await ctx.provider.getTransaction(hash);
      return tx ? { state: "SENT" } : { state: "REJECTED", reason };
    } catch {
      return { state: "UNKNOWN", reason };
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 輪詢交易收據，逾時回傳 null（交易維持 PENDING，之後再核對）。 */
export async function waitForReceipt(ctx: ChainContext, hash: string, timeoutMs = ctx.config.receiptTimeoutMs): Promise<TransactionReceipt | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const receipt = await ctx.provider.getTransactionReceipt(hash);
    if (receipt) return receipt;
    if (Date.now() >= deadline) return null;
    await sleep(ctx.chainId === 31337 ? 250 : 2_000);
  }
}

export type MintVerification =
  | { ok: true; tokenId: string; owner: string; blockNumber: number; blockTime: Date | null }
  | { ok: false; reason: string };

/**
 * 核對一筆鑄造交易：收據成功、交易對象是正確合約、chainId 一致、
 * 收據中有本合約發出的 ClaimMinted(claimId, wallet, tokenId)，且 ownerOf(tokenId) == wallet。
 * 通過時一併回傳交易所在區塊的時間（鏈上確認時間，與區塊瀏覽器顯示的一致）；查不到區塊時為 null。
 */
export async function verifyMintReceipt(
  ctx: ChainContext,
  kind: NftContractKind,
  receipt: TransactionReceipt,
  claimId: string,
  wallet: string,
): Promise<MintVerification> {
  if (receipt.status !== 1) return { ok: false, reason: "交易已上鏈但執行失敗（reverted），沒有鑄造任何 NFT。" };
  const address = ctx.addresses[kind];
  if (!receipt.to || getAddress(receipt.to) !== address) return { ok: false, reason: "交易對象不是設定的 GameLink 合約。" };
  // 區塊只用來取時間：查詢失敗不影響核對結果，由呼叫端改用伺服器時間
  const [tx, block] = await Promise.all([
    ctx.provider.getTransaction(receipt.hash),
    ctx.provider.getBlock(receipt.blockHash).catch(() => null),
  ]);
  if (!tx || tx.chainId !== BigInt(ctx.chainId)) return { ok: false, reason: "交易的 chainId 與設定不符。" };

  const iface = ctx.contracts[kind].interface;
  const expectedTo = getAddress(wallet);
  let tokenId: bigint | null = null;
  for (const log of receipt.logs) {
    if (getAddress(log.address) !== address) continue;
    let parsed: ReturnType<typeof iface.parseLog> = null;
    try {
      parsed = iface.parseLog({ topics: [...log.topics], data: log.data });
    } catch {
      parsed = null;
    }
    if (
      parsed?.name === "ClaimMinted" &&
      String(parsed.args.claimId).toLowerCase() === claimId.toLowerCase() &&
      getAddress(String(parsed.args.to)) === expectedTo
    ) {
      tokenId = BigInt(parsed.args.tokenId);
    }
  }
  if (tokenId === null) return { ok: false, reason: "交易收據中找不到對應此資格與錢包的 ClaimMinted 事件。" };
  const owner = getAddress(String(await ctx.contracts[kind].ownerOf(tokenId)));
  if (owner !== expectedTo) return { ok: false, reason: "ownerOf 與綁定錢包不符。" };
  return { ok: true, tokenId: tokenId.toString(), owner, blockNumber: receipt.blockNumber, blockTime: block ? new Date(block.timestamp * 1000) : null };
}

/** 以 claimId 查鏈上是否已鑄造（重啟／DB 崩潰後的核對依據）。 */
export async function findClaimOnChain(
  ctx: ChainContext,
  kind: NftContractKind,
  claimId: string,
): Promise<{ tokenId: string; owner: string; txHash: string | null } | null> {
  const contract = ctx.contracts[kind];
  const tokenId = BigInt(await contract.tokenIdForClaim(claimId));
  if (tokenId === BigInt(0)) return null;
  const owner = getAddress(String(await contract.ownerOf(tokenId)));
  let txHash: string | null = null;
  try {
    const events = await contract.queryFilter(contract.filters.ClaimMinted(claimId), ctx.config.fromBlock, "latest");
    txHash = events.at(-1)?.transactionHash ?? null;
  } catch {
    // 部分 RPC 限制 eth_getLogs 查詢範圍：請設定 NFT_FROM_BLOCK 為部署區塊
    txHash = null;
  }
  return { tokenId: tokenId.toString(), owner, txHash };
}

/** 只有測試網／正式瀏覽器才產生連結；本機 Hardhat 不假造 explorer link。 */
export function explorerTxUrl(config: ChainConfig, chainId: number | null, txHash: string | null): string | null {
  if (!config.explorerBaseUrl || !txHash || chainId === 31337) return null;
  return `${config.explorerBaseUrl}/tx/${txHash}`;
}
