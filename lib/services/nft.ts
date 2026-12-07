import { getAddress } from "ethers";
import { getChainConfig } from "@/lib/config";
import { getDb, writeTx, type DB } from "@/lib/db";
import type { AssetStatus } from "@/lib/domain/catalog";
import { AppError, Errors } from "@/lib/errors";
import {
  MintRejectedError,
  broadcastSigned,
  contractKindOf,
  ensureChainReady,
  explorerTxUrl,
  findClaimOnChain,
  getChainContext,
  preflightMint,
  runMintExclusive,
  signMintTransaction,
  verifyMintReceipt,
  waitForReceipt,
  type ChainContext,
  type NftContractKind,
} from "@/lib/nft/chain";
import { getAsset, newClaimId, type AssetRow } from "./assets";
import { tokenUriFor } from "./nft-metadata";
import { audit, type Role } from "./users";

/**
 * NFT 鑄造與核對（第 10 節）。流程：
 * DB 確認資格 → 驗證 session／擁有者／錢包／狀態 → （序列化）鏈上先查 claimId 是否已鑄造 → staticCall 預檢
 * → 簽交易並先寫入 PENDING＋tx hash → 廣播 → 收據／事件／chainId／ownerOf 核對 → CONFIRMED。
 * 失敗保留資格（FAILED 可重試）；狀態未知時維持 PENDING，不盲目重送；已完成的商品訂單不受影響、不會二次扣費。
 */

export type Actor = { id: number; role: Role };

/**
 * 時間來源。鑄造與核對會等待節點與區塊確認（Sepolia 常要數秒），所以每次寫入資料庫時才取當下時間，
 * 不沿用收到請求的時間。測試可傳入固定或遞增的時鐘。
 */
export type Clock = () => Date;
const systemClock: Clock = () => new Date();

export interface MintOutcome {
  assetId: number;
  status: AssetStatus;
  message: string;
  chainId: number | null;
  contractAddress: string | null;
  tokenId: string | null;
  txHash: string | null;
  explorerTxUrl: string | null;
}

function outcome(db: DB, assetId: number, message: string): MintOutcome {
  const a = getAsset(db, assetId)!;
  return {
    assetId: a.id,
    status: a.status,
    message,
    chainId: a.chain_id,
    contractAddress: a.contract_address,
    tokenId: a.token_id,
    txHash: a.tx_hash,
    explorerTxUrl: a.status === "CONFIRMED" ? explorerTxUrl(getChainConfig(), a.chain_id, a.tx_hash) : null,
  };
}

function loadForActor(db: DB, actor: Actor, assetId: number): AssetRow {
  const asset = getAsset(db, assetId);
  // 玩家只能操作自己的收藏；不存在與非本人一律回 404，避免探測
  if (!asset || (actor.role !== "ADMIN" && asset.user_id !== actor.id)) throw Errors.notFound("找不到這項收藏");
  return asset;
}

function assertMintable(asset: AssetRow): void {
  switch (asset.status) {
    case "CONFIRMED":
      throw Errors.conflict("ALREADY_MINTED", "這項收藏已經上鏈確認，不會重複鑄造。");
    case "PENDING":
      throw Errors.conflict("MINT_PENDING", "鑄造交易確認中，請按「核對」更新狀態，不會重複送出。");
    case "MOCK_ISSUED":
      throw Errors.conflict("MOCK_ASSET", "這是模擬模式發放的收藏，需由管理員執行 npm run nft:migrate-mock 遷移為「待鑄造」後才能鑄造。");
    default:
      return;
  }
}

function walletOf(db: DB, userId: number): string | null {
  return (db.prepare("SELECT wallet_address FROM users WHERE id = ?").pluck().get(userId) as string | null | undefined) ?? null;
}

function ensureClaimId(db: DB, asset: AssetRow): string {
  if (asset.claim_id) return asset.claim_id;
  const claimId = newClaimId();
  db.prepare("UPDATE assets SET claim_id = ? WHERE id = ? AND claim_id IS NULL").run(claimId, asset.id);
  return (db.prepare("SELECT claim_id FROM assets WHERE id = ?").pluck().get(asset.id) as string) ?? claimId;
}

function recordAttempt(db: DB, input: { assetId: number; chainId: number; contract: string; txHash: string; status: string; error?: string | null; now: Date }) {
  const iso = input.now.toISOString();
  const existing = db.prepare("SELECT id FROM mint_attempts WHERE tx_hash = ?").get(input.txHash) as { id: number } | undefined;
  if (existing) {
    db.prepare("UPDATE mint_attempts SET status = ?, error = ?, updated_at = ? WHERE id = ?").run(input.status, input.error ?? null, iso, existing.id);
  } else {
    db.prepare(
      "INSERT INTO mint_attempts (asset_id, chain_id, contract_address, tx_hash, status, error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(input.assetId, input.chainId, input.contract, input.txHash, input.status, input.error ?? null, iso, iso);
  }
}

/**
 * 標示為已上鏈確認。confirmed_at 記交易所在區塊的時間（與區塊瀏覽器一致），查不到區塊時才用伺服器時間 at；
 * 鑄造嘗試與稽核紀錄則記伺服器實際寫入的時間 at。
 */
function markConfirmed(
  db: DB,
  ctx: ChainContext,
  asset: AssetRow,
  kind: NftContractKind,
  data: { tokenId: string; owner: string; txHash: string; attemptStatus: "CONFIRMED" | "RECONCILED"; blockTime: Date | null },
  actor: Actor,
  at: Date,
): void {
  const confirmedAt = (data.blockTime ?? at).toISOString();
  writeTx(db, () => {
    db.prepare(
      `UPDATE assets SET status = 'CONFIRMED', chain_id = ?, contract_address = ?, token_id = ?, tx_hash = ?, mint_wallet = ?,
         metadata_uri = COALESCE(metadata_uri, ?), last_error = NULL, confirmed_at = ? WHERE id = ?`,
    ).run(ctx.chainId, ctx.addresses[kind], data.tokenId, data.txHash, data.owner, tokenUriFor(asset), confirmedAt, asset.id);
    recordAttempt(db, { assetId: asset.id, chainId: ctx.chainId, contract: ctx.addresses[kind], txHash: data.txHash, status: data.attemptStatus, now: at });
    audit(db, {
      actorId: actor.id,
      action: data.attemptStatus === "CONFIRMED" ? "NFT_MINT_CONFIRMED" : "NFT_RECONCILED_CONFIRMED",
      targetType: "asset",
      targetId: asset.id,
      metadata: { chainId: ctx.chainId, contract: ctx.addresses[kind], tokenId: data.tokenId, txHash: data.txHash },
      now: at,
    });
  });
}

function markFailed(db: DB, ctx: ChainContext, asset: AssetRow, kind: NftContractKind, reason: string, txHash: string | null, actor: Actor, at: Date): void {
  writeTx(db, () => {
    db.prepare("UPDATE assets SET status = 'FAILED', last_error = ? WHERE id = ? AND status <> 'CONFIRMED'").run(reason, asset.id);
    if (txHash) recordAttempt(db, { assetId: asset.id, chainId: ctx.chainId, contract: ctx.addresses[kind], txHash, status: "FAILED", error: reason, now: at });
    audit(db, { actorId: actor.id, action: "NFT_MINT_FAILED", targetType: "asset", targetId: asset.id, metadata: { reason, txHash }, now: at });
  });
}

/** 鏈上已存在此 claimId 的 NFT（例如先上鏈後 DB 崩潰）：以收據＋事件＋ownerOf 核對後補記為 CONFIRMED。 */
async function confirmFromChain(
  db: DB,
  ctx: ChainContext,
  asset: AssetRow,
  kind: NftContractKind,
  found: { tokenId: string; owner: string; txHash: string | null },
  actor: Actor,
  clock: Clock,
): Promise<MintOutcome> {
  const claimId = asset.claim_id!;
  // 只承認鑄造到「這位會員綁定的錢包」的 NFT；持有者不符時絕不標示為已確認
  const expectedWallet = asset.mint_wallet ?? walletOf(db, asset.user_id);
  if (!expectedWallet || found.owner.toLowerCase() !== expectedWallet.toLowerCase()) {
    const reason = `鏈上此資格的 NFT（Token #${found.tokenId}）持有者 ${found.owner} 與會員綁定的錢包不符，未標示為已上鏈；請管理員調查（不會重複鑄造）。`;
    markFailed(db, ctx, asset, kind, reason, null, actor, clock());
    return outcome(db, asset.id, reason);
  }
  const candidates = [...new Set([found.txHash, asset.tx_hash].filter((h): h is string => Boolean(h)))];
  for (const hash of candidates) {
    const receipt = await ctx.provider.getTransactionReceipt(hash);
    if (!receipt) continue;
    const verified = await verifyMintReceipt(ctx, kind, receipt, claimId, expectedWallet);
    if (verified.ok && verified.tokenId === found.tokenId) {
      markConfirmed(
        db,
        ctx,
        asset,
        kind,
        { tokenId: found.tokenId, owner: verified.owner, txHash: hash, attemptStatus: asset.tx_hash === hash ? "CONFIRMED" : "RECONCILED", blockTime: verified.blockTime },
        actor,
        clock(),
      );
      return outcome(db, asset.id, `已核對鏈上紀錄：Token #${found.tokenId}，持有者 ${verified.owner}。`);
    }
  }
  db.prepare("UPDATE assets SET last_error = ? WHERE id = ?").run(
    `鏈上已有此資格的 NFT（Token #${found.tokenId}），但查不到對應交易收據；請確認 NFT_FROM_BLOCK 設定後再核對。`,
    asset.id,
  );
  return outcome(db, asset.id, "鏈上已有此資格的 NFT，但無法取得交易收據，暫不標示為已確認。");
}

/** 玩家（自己的收藏）或管理員（重試）觸發鑄造。 */
export async function mintAsset(actor: Actor, assetId: number, clock: Clock = systemClock): Promise<MintOutcome> {
  const ctx = getChainContext();
  const db = getDb();
  const initial = loadForActor(db, actor, assetId);
  assertMintable(initial);
  const walletLower = walletOf(db, initial.user_id);
  if (!walletLower) {
    throw Errors.conflict(
      "WALLET_REQUIRED",
      actor.role === "ADMIN" ? "此會員尚未綁定錢包，無法鑄造。" : "請先到「個人資料」以 MetaMask 簽名綁定錢包。",
    );
  }
  await ensureChainReady(ctx);

  return runMintExclusive(async () => {
    const asset = getAsset(db, assetId)!;
    assertMintable(asset);
    const kind = contractKindOf(asset.kind);
    const claimId = ensureClaimId(db, asset);
    const to = getAddress(walletLower);

    // 1. 先以 claimId 核對：已在鏈上就補記，不重複送出
    const found = await findClaimOnChain(ctx, kind, claimId);
    if (found) return confirmFromChain(db, ctx, { ...asset, claim_id: claimId }, kind, found, actor, clock);

    // 2. staticCall 預檢（不花 gas）
    const uri = tokenUriFor(asset);
    try {
      await preflightMint(ctx, kind, claimId, to, uri);
    } catch (e) {
      if (e instanceof MintRejectedError) markFailed(db, ctx, asset, kind, e.message, null, actor, clock());
      throw e;
    }

    // 3. 簽交易 → 先寫入 PENDING＋tx hash（即使廣播後伺服器崩潰，也能依雜湊／claimId 核對）
    const { signed, hash } = await signMintTransaction(ctx, kind, claimId, to, uri);
    const submittedAt = clock();
    writeTx(db, () => {
      const changed = db
        .prepare(
          `UPDATE assets SET status = 'PENDING', chain_id = ?, contract_address = ?, tx_hash = ?, mint_wallet = ?, metadata_uri = ?, last_error = NULL
           WHERE id = ? AND status IN ('ELIGIBLE', 'FAILED')`,
        )
        .run(ctx.chainId, ctx.addresses[kind], hash, to, uri, asset.id).changes;
      if (changed !== 1) throw Errors.conflict("MINT_STATE_CHANGED", "這項收藏的鑄造狀態已改變，請重新整理頁面。");
      recordAttempt(db, { assetId: asset.id, chainId: ctx.chainId, contract: ctx.addresses[kind], txHash: hash, status: "PENDING", now: submittedAt });
      audit(db, { actorId: actor.id, action: "NFT_MINT_SUBMITTED", targetType: "asset", targetId: asset.id, metadata: { chainId: ctx.chainId, txHash: hash }, now: submittedAt });
    });

    // 4. 廣播
    const sent = await broadcastSigned(ctx, signed, hash);
    if (sent.state === "REJECTED") {
      const reason = `交易未被節點接受：${sent.reason}`;
      markFailed(db, ctx, asset, kind, reason, hash, actor, clock());
      throw new AppError(502, "MINT_FAILED", `${reason}。資格已保留，可稍後重試。`);
    }
    if (sent.state === "UNKNOWN") {
      db.prepare("UPDATE assets SET last_error = ? WHERE id = ?").run("無法確認交易是否已送出，請稍後按「核對」。", asset.id);
      return outcome(db, asset.id, "無法確認交易是否已送出；為避免重複鑄造，請稍後按「核對」而不是重送。");
    }

    // 5. 等收據並核對
    const receipt = await waitForReceipt(ctx, hash);
    if (!receipt) return outcome(db, asset.id, "交易已送出，正在等待區塊確認；稍後可按「核對」更新狀態。");
    const verified = await verifyMintReceipt(ctx, kind, receipt, claimId, to);
    if (!verified.ok) {
      markFailed(db, ctx, asset, kind, verified.reason, hash, actor, clock());
      throw new AppError(502, "MINT_FAILED", `${verified.reason} 資格已保留，可重試。`);
    }
    markConfirmed(
      db,
      ctx,
      asset,
      kind,
      { tokenId: verified.tokenId, owner: verified.owner, txHash: hash, attemptStatus: "CONFIRMED", blockTime: verified.blockTime },
      actor,
      clock(),
    );
    return outcome(db, asset.id, `鑄造成功：Token #${verified.tokenId} 已由伺服器核對收據、事件與 ownerOf。`);
  });
}

/**
 * 核對（reconcile）：依 claimId 查鏈上 → 有則以收據核對後標示 CONFIRMED；
 * 沒有則依 tx hash 判斷仍在等待、已失敗（reverted）或交易不存在（可重試）。
 * DB 顯示 CONFIRMED 但鏈上查無（例如本機鏈重啟）時，改回「待鑄造」並保留歷史紀錄。
 */
export async function reconcileAsset(actor: Actor, assetId: number, clock: Clock = systemClock): Promise<MintOutcome> {
  const ctx = getChainContext();
  const db = getDb();
  const initial = loadForActor(db, actor, assetId);
  if (initial.status === "MOCK_ISSUED") throw Errors.conflict("MOCK_ASSET", "模擬收藏沒有鏈上紀錄可以核對。");
  await ensureChainReady(ctx);

  return runMintExclusive(async () => {
    const asset = getAsset(db, assetId)!;
    const kind = contractKindOf(asset.kind);
    if (!asset.claim_id) return outcome(db, asset.id, "尚未建立鏈上資格。");

    const found = await findClaimOnChain(ctx, kind, asset.claim_id);
    if (found) {
      if (
        asset.status === "CONFIRMED" &&
        asset.token_id === found.tokenId &&
        asset.contract_address === ctx.addresses[kind] &&
        found.owner.toLowerCase() === asset.mint_wallet?.toLowerCase()
      ) {
        return outcome(db, asset.id, `鏈上核對一致：Token #${found.tokenId}，持有者 ${found.owner}。`);
      }
      return confirmFromChain(db, ctx, asset, kind, found, actor, clock);
    }

    if (asset.status === "CONFIRMED") {
      const at = clock();
      writeTx(db, () => {
        db.prepare(
          `UPDATE assets SET status = 'ELIGIBLE', chain_id = NULL, contract_address = NULL, token_id = NULL, tx_hash = NULL,
             confirmed_at = NULL, last_error = ? WHERE id = ?`,
        ).run("目前設定的合約查無此 NFT（本機鏈可能已重啟或合約已重新部署），已改回待鑄造；舊紀錄保留在鑄造嘗試中。", asset.id);
        audit(db, { actorId: actor.id, action: "NFT_RECONCILED_MISSING", targetType: "asset", targetId: asset.id, metadata: { previousTokenId: asset.token_id }, now: at });
      });
      return outcome(db, asset.id, "鏈上查無此 NFT，已改回「待鑄造」。");
    }

    if (asset.tx_hash) {
      const receipt = await ctx.provider.getTransactionReceipt(asset.tx_hash);
      if (receipt) {
        // 已有收據但 claimId 在鏈上仍未鑄造：交易失敗（reverted）或不是這筆資格的鑄造交易
        const reason = receipt.status === 1 ? "交易收據與鏈上資格不一致（此交易沒有鑄造這項收藏）。" : "交易已上鏈但執行失敗（reverted），沒有鑄造任何 NFT。";
        markFailed(db, ctx, asset, kind, `${reason}資格已保留，可重新鑄造。`, asset.tx_hash, actor, clock());
        return outcome(db, asset.id, reason);
      }
      const tx = await ctx.provider.getTransaction(asset.tx_hash);
      if (tx) {
        db.prepare("UPDATE assets SET status = 'PENDING', last_error = NULL WHERE id = ? AND status <> 'CONFIRMED'").run(asset.id);
        return outcome(db, asset.id, "交易仍在等待打包，請稍後再核對。");
      }
      markFailed(db, ctx, asset, kind, "鏈上查無此交易（可能未送出或已被丟棄）。資格已保留，可重新鑄造。", asset.tx_hash, actor, clock());
      return outcome(db, asset.id, "鏈上查無此交易，已標示為可重試。");
    }
    return outcome(db, asset.id, asset.status === "FAILED" ? "尚未上鏈，可重新鑄造。" : "尚未鑄造。");
  });
}

export type CheckState = "pass" | "fail" | "skip";
export interface ChainCheck {
  key: string;
  label: string;
  expected: string;
  actual: string;
  state: CheckState;
}
export interface ChainInspection {
  assetId: number;
  status: AssetStatus;
  /** CONFIRMED 且所有檢查都通過 */
  verified: boolean;
  /** 鏈上與資料庫不一致（需要按「核對」更新） */
  mismatch: boolean;
  chainId: number;
  contractAddress: string;
  claimId: string | null;
  tokenId: string | null;
  txHash: string | null;
  explorerTxUrl: string | null;
  checks: ChainCheck[];
  checkedAt: string;
}

const eqAddr = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/**
 * 鏈上核對畫面用的唯讀檢查（不修改資料庫）：直接向節點查詢 chainId、合約程式碼、tokenIdForClaim、
 * ownerOf、tokenURI、locked 與交易收據／ClaimMinted 事件，逐項和資料庫紀錄比對。
 */
export async function inspectAsset(actor: Actor, assetId: number, now: Date = new Date()): Promise<ChainInspection> {
  const ctx = getChainContext();
  const db = getDb();
  const asset = loadForActor(db, actor, assetId);
  if (asset.status === "MOCK_ISSUED") throw Errors.conflict("MOCK_ASSET", "模擬收藏沒有鏈上紀錄可以核對。");
  const kind = contractKindOf(asset.kind);
  const address = ctx.addresses[kind];
  const contract = ctx.contracts[kind];
  const wallet = asset.mint_wallet ?? walletOf(db, asset.user_id);
  const checks: ChainCheck[] = [];
  const skip = (key: string, label: string, expected: string, why: string) => checks.push({ key, label, expected, actual: why, state: "skip" });

  let rpcChainId: number;
  try {
    rpcChainId = Number(BigInt(await ctx.provider.send("eth_chainId", [])));
  } catch {
    throw new AppError(503, "CHAIN_UNAVAILABLE", "無法連線到區塊鏈節點（RPC_URL）。本機展示請先執行 npm run chain:node 並部署合約。");
  }
  checks.push({ key: "chain", label: "節點 chainId", expected: String(ctx.chainId), actual: String(rpcChainId), state: rpcChainId === ctx.chainId ? "pass" : "fail" });

  const code = await ctx.provider.getCode(address);
  const hasCode = Boolean(code && code !== "0x");
  checks.push({
    key: "code",
    label: "合約程式碼",
    expected: `${kind === "MEMBERSHIP" ? "會員卡" : "收藏品"}合約已部署`,
    actual: hasCode ? `已部署（${(code.length - 2) / 2} bytes）` : "此地址沒有合約",
    state: hasCode ? "pass" : "fail",
  });

  const confirmed = asset.status === "CONFIRMED";
  let tokenId: bigint | null = null;
  if (!hasCode || !asset.claim_id) {
    skip("claim", "tokenIdForClaim(claimId)", confirmed ? `#${asset.token_id}` : "尚未鑄造（0）", hasCode ? "尚未建立鏈上資格" : "合約不存在，無法查詢");
  } else {
    const onChain = BigInt(await contract.tokenIdForClaim(asset.claim_id));
    tokenId = onChain === BigInt(0) ? null : onChain;
    checks.push({
      key: "claim",
      label: "tokenIdForClaim(claimId)",
      expected: confirmed ? `#${asset.token_id}` : "尚未鑄造（0）",
      actual: tokenId === null ? "尚未鑄造（0）" : `#${tokenId}`,
      state: confirmed ? (tokenId !== null && tokenId.toString() === asset.token_id ? "pass" : "fail") : tokenId === null ? "pass" : "fail",
    });
  }

  if (tokenId === null) {
    skip("owner", "ownerOf(tokenId)", wallet ?? "已綁定的錢包", "尚未鑄造，沒有 tokenId");
    skip("uri", "tokenURI(tokenId)", asset.metadata_uri ?? tokenUriFor(asset), "尚未鑄造，沒有 tokenId");
    skip("locked", "locked(tokenId)", "true（不可轉讓）", "尚未鑄造，沒有 tokenId");
  } else {
    const owner = getAddress(String(await contract.ownerOf(tokenId)));
    checks.push({ key: "owner", label: "ownerOf(tokenId)", expected: wallet ? getAddress(wallet) : "已綁定的錢包", actual: owner, state: eqAddr(owner, wallet) ? "pass" : "fail" });
    const uri = String(await contract.tokenURI(tokenId));
    const expectedUri = asset.metadata_uri ?? tokenUriFor(asset);
    checks.push({ key: "uri", label: "tokenURI(tokenId)", expected: expectedUri, actual: uri, state: uri === expectedUri ? "pass" : "fail" });
    const locked = Boolean(await contract.locked(tokenId));
    checks.push({ key: "locked", label: "locked(tokenId)", expected: "true（不可轉讓）", actual: locked ? "true（不可轉讓）" : "false", state: locked ? "pass" : "fail" });
  }

  if (!asset.tx_hash) {
    skip("receipt", "交易收據與 ClaimMinted 事件", "成功（status 1）且事件相符", "尚未送出交易");
  } else {
    const receipt = await ctx.provider.getTransactionReceipt(asset.tx_hash);
    if (!receipt) {
      const tx = await ctx.provider.getTransaction(asset.tx_hash);
      checks.push({
        key: "receipt",
        label: "交易收據與 ClaimMinted 事件",
        expected: "成功（status 1）且事件相符",
        actual: tx ? "交易等待打包中，尚無收據" : "節點查無此交易",
        state: confirmed || !tx ? "fail" : "skip",
      });
    } else if (!wallet || !asset.claim_id) {
      checks.push({ key: "receipt", label: "交易收據與 ClaimMinted 事件", expected: "成功（status 1）且事件相符", actual: "缺少錢包或資格資料", state: "fail" });
    } else {
      const v = await verifyMintReceipt(ctx, kind, receipt, asset.claim_id, wallet);
      const matches = v.ok && (tokenId === null || v.tokenId === tokenId.toString());
      checks.push({
        key: "receipt",
        label: "交易收據與 ClaimMinted 事件",
        expected: "成功（status 1）且事件相符",
        actual: v.ok ? `成功：區塊 #${v.blockNumber}，ClaimMinted → Token #${v.tokenId}` : v.reason,
        state: matches ? "pass" : "fail",
      });
    }
  }

  const failed = checks.some((c) => c.state === "fail");
  return {
    assetId: asset.id,
    status: asset.status,
    verified: confirmed && !failed,
    mismatch: failed,
    chainId: ctx.chainId,
    contractAddress: address,
    claimId: asset.claim_id,
    tokenId: tokenId?.toString() ?? asset.token_id,
    txHash: asset.tx_hash,
    explorerTxUrl: confirmed ? explorerTxUrl(ctx.config, asset.chain_id, asset.tx_hash) : null,
    checks,
    checkedAt: now.toISOString(),
  };
}
