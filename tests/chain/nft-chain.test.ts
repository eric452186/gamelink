import { Contract, Wallet, getAddress, hexlify, randomBytes, type HDNodeWallet, type JsonRpcProvider } from "ethers";
import type { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as adminMintRoute } from "@/app/api/admin/assets/[id]/mint/route";
import { POST as mintRoute } from "@/app/api/assets/[id]/mint/route";
import { POST as reconcileRoute } from "@/app/api/assets/[id]/reconcile/route";
import { GET as metadataRoute } from "@/app/api/nft/metadata/[slug]/route";
import { POST as nonceHandler } from "@/app/api/wallet/nonce/route";
import { POST as verifyHandler } from "@/app/api/wallet/verify/route";
import { getPublicNftConfig } from "@/lib/config";
import { closeDb, getDb, writeTx } from "@/lib/db";
import type { AppError } from "@/lib/errors";
import { getChainContext } from "@/lib/nft/chain";
import { ADVENTURER_BADGE, getAsset, issueAsset, migrateMockAssetsToEligible, type AssetRow } from "@/lib/services/assets";
import { inspectAsset, mintAsset, reconcileAsset, type MintOutcome } from "@/lib/services/nft";
import { tokenUriFor } from "@/lib/services/nft-metadata";
import { memberNumber } from "@/lib/services/users";
import { createWalletChallenge, verifyWalletChallenge } from "@/lib/services/wallet";
import { createAdmin, createPlayer, ctx, json, makeReq } from "../helpers/api";
import { LOCAL_CHAIN_ID, deployGameLink, hardhatAccount, startHardhatNode, type LocalChain } from "./hardhat";

/**
 * 第 10／12 節鏈上驗收：在本機 Hardhat 節點上實際部署合約、綁定錢包、鑄造與核對。
 * 資料庫為記憶體 SQLite；所有帳戶都是本機測試帳戶或隨機產生的錢包，不涉及任何真實資金。
 */

const HOST = "localhost:3000";
let chain: LocalChain;
let provider: JsonRpcProvider;
let membership: Contract;
let collectibles: Contract;
let admin: { id: number; token: string };

type Player = { id: number; token: string; email: string; wallet: HDNodeWallet; actor: { id: number; role: "PLAYER" } };

/** 模擬伺服器重啟：丟掉鏈上連線快取與序列化佇列（資料庫與鏈上狀態保留） */
function restartServer() {
  const g = globalThis as { __gamelinkChain?: unknown; __gamelinkMintQueue?: unknown };
  g.__gamelinkChain = undefined;
  g.__gamelinkMintQueue = undefined;
}

async function withManualMining<T>(fn: () => Promise<T>): Promise<T> {
  await provider.send("evm_setAutomine", [false]);
  process.env.MINT_RECEIPT_TIMEOUT_MS = "1000";
  restartServer();
  try {
    return await fn();
  } finally {
    await provider.send("evm_setAutomine", [true]);
    process.env.MINT_RECEIPT_TIMEOUT_MS = "5000";
    restartServer();
  }
}

function errorOf(fn: () => unknown): AppError {
  try {
    fn();
  } catch (e) {
    return e as AppError;
  }
  throw new Error("預期會丟出錯誤");
}

async function bindWallet(userId: number, wallet: { address: string; signMessage(message: string): Promise<string> }) {
  const challenge = createWalletChallenge(userId, { address: wallet.address, chainId: LOCAL_CHAIN_ID }, HOST);
  return verifyWalletChallenge(userId, { nonce: challenge.nonce, signature: await wallet.signMessage(challenge.message) });
}

async function playerWithWallet(): Promise<Player> {
  const p = await createPlayer();
  const wallet = Wallet.createRandom();
  await bindWallet(p.id, wallet);
  return { ...p, wallet, actor: { id: p.id, role: "PLAYER" } };
}

function membershipAsset(userId: number): AssetRow {
  return getDb().prepare("SELECT * FROM assets WHERE user_id = ? AND kind = 'MEMBERSHIP'").get(userId) as AssetRow;
}

function issueBadge(userId: number): AssetRow {
  const db = getDb();
  return writeTx(db, () => issueAsset(db, { userId, template: ADVENTURER_BADGE, sourceType: "TASK", now: new Date() }));
}

function row(assetId: number): AssetRow {
  return getAsset(getDb(), assetId)!;
}

function attempts(assetId: number): { tx_hash: string; status: string }[] {
  return getDb().prepare("SELECT tx_hash, status FROM mint_attempts WHERE asset_id = ? ORDER BY id").all(assetId) as { tx_hash: string; status: string }[];
}

function attemptTimes(assetId: number): { status: string; created_at: string; updated_at: string }[] {
  return getDb().prepare("SELECT status, created_at, updated_at FROM mint_attempts WHERE asset_id = ? ORDER BY id").all(assetId) as {
    status: string;
    created_at: string;
    updated_at: string;
  }[];
}

const auditTimes = (assetId: number) =>
  getDb().prepare("SELECT action, created_at FROM audit_logs WHERE target_type = 'asset' AND target_id = ? ORDER BY id").all(String(assetId)) as {
    action: string;
    created_at: string;
  }[];

/** 交易所在區塊的時間（鏈上確認時間），不經過應用程式碼、直接向節點查詢 */
async function blockTimeOf(txHash: string): Promise<string> {
  const receipt = await provider.getTransactionReceipt(txHash);
  const block = await provider.getBlock(receipt!.blockHash);
  return new Date(block!.timestamp * 1000).toISOString();
}

/** 取得合約拒絕的自訂錯誤名稱（ethers 只有 staticCall 會依合約 ABI 解碼；送交易時改從 error.data 解碼） */
async function revertName(c: Contract, attempt: Promise<unknown>): Promise<string | null> {
  try {
    await attempt;
  } catch (e) {
    const err = e as { revert?: { name?: string } | null; data?: unknown };
    if (err.revert?.name) return err.revert.name;
    return typeof err.data === "string" && err.data.length >= 10 ? (c.interface.parseError(err.data)?.name ?? null) : null;
  }
  throw new Error("預期會被合約拒絕");
}

/**
 * 跳過 estimateGas、強制把交易送上鏈並打包：確認合約真的在鏈上 revert（收據 status 0），而不只是錢包預估失敗。
 * （Hardhat 自動挖礦時失敗交易會直接丟錯，因此這裡暫時改為手動挖礦。）
 */
async function forcedTxStatus(send: () => Promise<{ hash: string }>): Promise<number | null> {
  await provider.send("evm_setAutomine", [false]);
  try {
    const tx = await send();
    await provider.send("evm_mine", []);
    return (await provider.getTransactionReceipt(tx.hash))?.status ?? null;
  } finally {
    await provider.send("evm_setAutomine", [true]);
  }
}

const audits = (assetId: number) =>
  getDb().prepare("SELECT action FROM audit_logs WHERE target_type = 'asset' AND target_id = ? ORDER BY id").pluck().all(String(assetId)) as string[];

const nonceRoute = (req: NextRequest) => nonceHandler(req, ctx());
const verifyRoute = (req: NextRequest) => verifyHandler(req, ctx());
const minterAs = (c: Contract) => c.connect(hardhatAccount(1, provider)) as Contract;
const randomClaim = () => hexlify(randomBytes(32));

beforeAll(async () => {
  chain = await startHardhatNode();
  provider = chain.provider;
  ({ membership, collectibles } = await deployGameLink(provider));
  process.env.NFT_MODE = "chain";
  process.env.CHAIN_ID = String(LOCAL_CHAIN_ID);
  process.env.RPC_URL = chain.url;
  process.env.MEMBERSHIP_CONTRACT_ADDRESS = await membership.getAddress();
  process.env.COLLECTIBLES_CONTRACT_ADDRESS = await collectibles.getAddress();
  // 帳戶 #1：Hardhat 公開測試帳戶，只在這個本機測試鏈上擔任 minter
  process.env.MINTER_PRIVATE_KEY = hardhatAccount(1).privateKey;
  process.env.MINT_RECEIPT_TIMEOUT_MS = "5000";
  process.env.NFT_FROM_BLOCK = "0";
  delete process.env.NFT_METADATA_BASE_URL;
  delete process.env.EXPLORER_BASE_URL;
  closeDb();
  restartServer();
  admin = await createAdmin();
});

afterAll(async () => {
  closeDb();
  restartServer();
  await chain?.stop();
});

describe("錢包簽名綁定（nonce、domain、chain ID、有效期）", () => {
  it("簽名訊息綁定網域、URI、chain ID、nonce 與有效期；資料庫只存 nonce 雜湊；驗證成功後綁定", async () => {
    const p = await createPlayer();
    const w = Wallet.createRandom();
    const challenge = createWalletChallenge(p.id, { address: w.address.toLowerCase(), chainId: LOCAL_CHAIN_ID }, HOST);
    expect(challenge.address).toBe(w.address);
    expect(challenge.message).toContain(`${HOST} wants you to sign in with your Ethereum account:\n${w.address}`);
    expect(challenge.message).toContain("URI: http://localhost:3000");
    expect(challenge.message).toContain(`Chain ID: ${LOCAL_CHAIN_ID}`);
    expect(challenge.message).toContain(`Nonce: ${challenge.nonce}`);
    expect(challenge.message).toContain(memberNumber(p.id));
    expect(challenge.message).toMatch(/Expiration Time: \d{4}-\d{2}-\d{2}T/);
    const stored = getDb().prepare("SELECT nonce_hash FROM wallet_nonces WHERE user_id = ?").pluck().get(p.id) as string;
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(stored).not.toContain(challenge.nonce);

    const result = verifyWalletChallenge(p.id, { nonce: challenge.nonce, signature: await w.signMessage(challenge.message) });
    expect(result.walletAddress).toBe(w.address.toLowerCase());
    expect(getDb().prepare("SELECT wallet_address FROM users WHERE id = ?").pluck().get(p.id)).toBe(w.address.toLowerCase());
  });

  it("同一個 nonce 不能重放；產生新 challenge 會讓舊的失效", async () => {
    const p = await createPlayer();
    const w = Wallet.createRandom();
    const first = createWalletChallenge(p.id, { address: w.address, chainId: LOCAL_CHAIN_ID }, HOST);
    const second = createWalletChallenge(p.id, { address: w.address, chainId: LOCAL_CHAIN_ID }, HOST);
    const oldSig = await w.signMessage(first.message);
    expect(errorOf(() => verifyWalletChallenge(p.id, { nonce: first.nonce, signature: oldSig })).code).toBe("NONCE_USED");

    const sig = await w.signMessage(second.message);
    verifyWalletChallenge(p.id, { nonce: second.nonce, signature: sig });
    const replay = errorOf(() => verifyWalletChallenge(p.id, { nonce: second.nonce, signature: sig }));
    expect(replay.status).toBe(409);
    expect(replay.code).toBe("NONCE_USED");
  });

  it("過期（5 分鐘）的簽名請求不能使用，且嘗試後即作廢", async () => {
    const p = await createPlayer();
    const w = Wallet.createRandom();
    const old = createWalletChallenge(p.id, { address: w.address, chainId: LOCAL_CHAIN_ID }, HOST, new Date(Date.now() - 6 * 60 * 1000));
    const sig = await w.signMessage(old.message);
    const err = errorOf(() => verifyWalletChallenge(p.id, { nonce: old.nonce, signature: sig }));
    expect(err.status).toBe(400);
    expect(err.message).toContain("過期");
    expect(errorOf(() => verifyWalletChallenge(p.id, { nonce: old.nonce, signature: sig })).code).toBe("NONCE_USED");
    expect(getDb().prepare("SELECT wallet_address FROM users WHERE id = ?").pluck().get(p.id)).toBeNull();
  });

  it("簽名者不是要綁定的地址、chain ID 錯誤、網域不符都會被拒絕", async () => {
    const p = await createPlayer();
    const target = Wallet.createRandom();
    const attacker = Wallet.createRandom();
    const challenge = createWalletChallenge(p.id, { address: target.address, chainId: LOCAL_CHAIN_ID }, HOST);
    const wrongSigner = errorOf(() => verifyWalletChallenge(p.id, { nonce: challenge.nonce, signature: "0x" + "11".repeat(65) }));
    expect(wrongSigner.status).toBe(400);
    const c2 = createWalletChallenge(p.id, { address: target.address, chainId: LOCAL_CHAIN_ID }, HOST);
    const forged = errorOf(() => verifyWalletChallenge(p.id, { nonce: c2.nonce, signature: "0x" }));
    expect(forged.status).toBe(400);
    const c3 = createWalletChallenge(p.id, { address: target.address, chainId: LOCAL_CHAIN_ID }, HOST);
    const bySomeoneElse = await attacker.signMessage(c3.message);
    const mismatch = errorOf(() => verifyWalletChallenge(p.id, { nonce: c3.nonce, signature: bySomeoneElse }));
    expect(mismatch.message).toContain("簽名者與要綁定的錢包地址不符");

    expect(errorOf(() => createWalletChallenge(p.id, { address: target.address, chainId: 1 }, HOST)).status).toBe(400);
    expect(errorOf(() => createWalletChallenge(p.id, { address: target.address, chainId: LOCAL_CHAIN_ID }, "evil.example")).status).toBe(400);
    expect(getDb().prepare("SELECT wallet_address FROM users WHERE id = ?").pluck().get(p.id)).toBeNull();
  });

  it("同一個錢包不能綁定兩個帳號", async () => {
    const a = await playerWithWallet();
    const b = await createPlayer();
    const err = errorOf(() => createWalletChallenge(b.id, { address: a.wallet.address, chainId: LOCAL_CHAIN_ID }, HOST));
    expect(err.status).toBe(409);
    expect(err.code).toBe("WALLET_TAKEN");
  });

  it("API：nonce → 簽名 → verify；不接受多餘欄位、不能重放；管理員與跨站請求被拒", async () => {
    const p = await createPlayer();
    const w = Wallet.createRandom();
    const wrongChain = await json(await nonceRoute(makeReq("POST", "/api/wallet/nonce", { token: p.token, body: { address: w.address, chainId: 1 } })));
    expect(wrongChain.status).toBe(400);
    const issued = await json<{ nonce: string; message: string }>(
      await nonceRoute(makeReq("POST", "/api/wallet/nonce", { token: p.token, body: { address: w.address, chainId: LOCAL_CHAIN_ID } })),
    );
    expect(issued.status).toBe(200);
    const signature = await w.signMessage(issued.data.message);
    // 不接受私鑰等額外欄位（strict schema），也不會因此作廢 nonce
    const extra = await json(
      await verifyRoute(makeReq("POST", "/api/wallet/verify", { token: p.token, body: { nonce: issued.data.nonce, signature, privateKey: hardhatAccount(5).privateKey } })),
    );
    expect(extra.status).toBe(400);
    const ok = await json<{ walletAddress: string }>(await verifyRoute(makeReq("POST", "/api/wallet/verify", { token: p.token, body: { nonce: issued.data.nonce, signature } })));
    expect(ok.status).toBe(200);
    expect(ok.data.walletAddress).toBe(w.address.toLowerCase());
    const replay = await json(await verifyRoute(makeReq("POST", "/api/wallet/verify", { token: p.token, body: { nonce: issued.data.nonce, signature } })));
    expect(replay.status).toBe(409);

    const asAdmin = await json(await nonceRoute(makeReq("POST", "/api/wallet/nonce", { token: admin.token, body: { address: w.address, chainId: LOCAL_CHAIN_ID } })));
    expect(asAdmin.status).toBe(403);
    const crossSite = await json(
      await nonceRoute(makeReq("POST", "/api/wallet/nonce", { token: p.token, origin: "https://evil.example", body: { address: w.address, chainId: LOCAL_CHAIN_ID } })),
    );
    expect(crossSite.status).toBe(403);
  });
});

describe("鑄造：只有核對收據、事件與 ownerOf 後才標示已上鏈", () => {
  let first: Player;
  let firstAsset: AssetRow;
  let firstOutcome: MintOutcome;

  it("鑄造會員卡：tokenId 從 1 開始；真實 tokenId／txHash 可直接向節點核對", async () => {
    first = await playerWithWallet();
    firstAsset = membershipAsset(first.id);
    expect(firstAsset.status).toBe("ELIGIBLE");
    expect(firstAsset.claim_id).toMatch(/^0x[0-9a-f]{64}$/);

    firstOutcome = await mintAsset(first.actor, firstAsset.id);
    expect(firstOutcome.status).toBe("CONFIRMED");
    expect(firstOutcome.tokenId).toBe("1");
    expect(firstOutcome.explorerTxUrl).toBeNull(); // 本機鏈不假造 explorer 連結

    const saved = row(firstAsset.id);
    expect(saved).toMatchObject({ status: "CONFIRMED", token_id: "1", chain_id: LOCAL_CHAIN_ID, tx_hash: firstOutcome.txHash, mint_wallet: first.wallet.address });
    expect(saved.contract_address).toBe(await membership.getAddress());
    expect(attempts(firstAsset.id)).toEqual([{ tx_hash: firstOutcome.txHash, status: "CONFIRMED" }]);
    // 確認時間 = 交易所在區塊的時間（與區塊瀏覽器一致），不是收到鑄造請求的時間
    expect(saved.confirmed_at).toBe(await blockTimeOf(firstOutcome.txHash!));

    // 以下完全不經過應用程式碼，直接向節點查詢
    const receipt = await provider.getTransactionReceipt(firstOutcome.txHash!);
    expect(receipt?.status).toBe(1);
    expect(getAddress(receipt!.to!)).toBe(await membership.getAddress());
    const event = receipt!.logs.map((l) => membership.interface.parseLog(l)).find((e) => e?.name === "ClaimMinted");
    expect(event?.args.claimId).toBe(firstAsset.claim_id);
    expect(getAddress(event!.args.to)).toBe(first.wallet.address);
    expect(event?.args.tokenId).toBe(BigInt(1));
    expect(await membership.ownerOf(1)).toBe(first.wallet.address);
    expect(await membership.tokenURI(1)).toBe("http://localhost:3000/api/nft/metadata/membership-card.json");
    expect(await membership.tokenIdForClaim(firstAsset.claim_id)).toBe(BigInt(1));
    expect(await membership.locked(1)).toBe(true);

    const inspection = await inspectAsset(first.actor, firstAsset.id);
    expect(inspection.verified).toBe(true);
    expect(inspection.checks.map((c) => [c.key, c.state])).toEqual([
      ["chain", "pass"],
      ["code", "pass"],
      ["claim", "pass"],
      ["owner", "pass"],
      ["uri", "pass"],
      ["locked", "pass"],
      ["receipt", "pass"],
    ]);
  });

  it("重複鑄造失敗：服務層回 409，合約也拒絕相同 claimId（強制送出的交易在鏈上 revert）", async () => {
    const before = await membership.totalMinted();
    await expect(mintAsset(first.actor, firstAsset.id)).rejects.toMatchObject({ status: 409, code: "ALREADY_MINTED" });
    const minter = minterAs(membership);
    const to = Wallet.createRandom().address;
    expect(await revertName(membership, minter.mint.staticCall(firstAsset.claim_id, to, "ipfs://dup"))).toBe("ClaimAlreadyUsed");
    expect(await revertName(membership, minter.mint(firstAsset.claim_id, to, "ipfs://dup"))).toBe("ClaimAlreadyUsed");
    expect(await forcedTxStatus(() => minter.mint(firstAsset.claim_id, to, "ipfs://dup", { gasLimit: 500_000 }))).toBe(0);
    expect(await membership.totalMinted()).toBe(before);
  });

  it("未授權 mint 失敗：非 minter（含玩家自己的錢包）呼叫 mint 會被合約拒絕", async () => {
    const before = await membership.totalMinted();
    const outsider = membership.connect(hardhatAccount(2, provider)) as Contract;
    const to = hardhatAccount(2).address;
    expect(await revertName(membership, outsider.mint.staticCall(randomClaim(), to, "ipfs://x"))).toBe("AccessControlUnauthorizedAccount");
    expect(await revertName(membership, outsider.mint(randomClaim(), to, "ipfs://x"))).toBe("AccessControlUnauthorizedAccount");
    expect(await forcedTxStatus(() => outsider.mint(randomClaim(), to, "ipfs://x", { gasLimit: 500_000 }))).toBe(0);
    await provider.send("hardhat_setBalance", [first.wallet.address, "0xDE0B6B3A7640000"]);
    const self = membership.connect(first.wallet.connect(provider)) as Contract;
    expect(await revertName(membership, self.mint.staticCall(randomClaim(), first.wallet.address, "ipfs://x"))).toBe("AccessControlUnauthorizedAccount");
    expect(await membership.totalMinted()).toBe(before);
  });

  it("轉移失敗：transferFrom、safeTransferFrom、approve 都被拒絕，ownerOf 不變", async () => {
    await provider.send("hardhat_setBalance", [first.wallet.address, "0xDE0B6B3A7640000"]);
    const holder = membership.connect(first.wallet.connect(provider)) as Contract;
    const someone = Wallet.createRandom().address;
    const from = first.wallet.address;
    expect(await revertName(membership, holder.transferFrom.staticCall(from, someone, 1))).toBe("SoulboundTokenNonTransferable");
    expect(await revertName(membership, holder["safeTransferFrom(address,address,uint256)"].staticCall(from, someone, 1))).toBe("SoulboundTokenNonTransferable");
    expect(await revertName(membership, holder.approve.staticCall(someone, 1))).toBe("ApprovalsDisabled");
    expect(await forcedTxStatus(() => holder.transferFrom(from, someone, 1, { gasLimit: 200_000 }))).toBe(0);
    expect(await membership.ownerOf(1)).toBe(first.wallet.address);
    expect(await membership.balanceOf(someone)).toBe(BigInt(0));
  });

  it("合約預檢拒絕（錢包已有會員卡）：標示 FAILED、不送交易、不標 CONFIRMED", async () => {
    const q = await playerWithWallet();
    await (await minterAs(membership).mint(randomClaim(), q.wallet.address, "ipfs://already")).wait();
    const asset = membershipAsset(q.id);
    const before = await membership.totalMinted();
    await expect(mintAsset(q.actor, asset.id)).rejects.toMatchObject({ code: "MINT_REJECTED" });
    const saved = row(asset.id);
    expect(saved.status).toBe("FAILED");
    expect(saved.last_error).toContain("每個錢包限一張");
    expect(saved.tx_hash).toBeNull();
    expect(saved.token_id).toBeNull();
    expect(await membership.totalMinted()).toBe(before);
  });

  it("交易上鏈但 revert：核對後標示 FAILED（不是 CONFIRMED），資格保留、恢復後可重新鑄造", async () => {
    const r = await playerWithWallet();
    const asset = issueBadge(r.id);
    const role = await collectibles.MINTER_ROLE();
    const minterAddress = hardhatAccount(1).address;
    let txHash = "";
    await withManualMining(async () => {
      const pending = await mintAsset(r.actor, asset.id);
      expect(pending.status).toBe("PENDING");
      txHash = pending.txHash!;
      expect(row(asset.id)).toMatchObject({ status: "PENDING", tx_hash: txHash, token_id: null });
      // 管理員以較高手續費在同一個區塊先撤銷 minter 權限 → 鑄造交易 revert
      const fee = await provider.getFeeData();
      await collectibles.revokeRole(role, minterAddress, { maxPriorityFeePerGas: fee.maxPriorityFeePerGas! * BigInt(100), maxFeePerGas: fee.maxFeePerGas! * BigInt(100) });
      await provider.send("evm_mine", []);
    });
    expect((await provider.getTransactionReceipt(txHash))?.status).toBe(0);

    const result = await reconcileAsset(r.actor, asset.id);
    expect(result.status).toBe("FAILED");
    const saved = row(asset.id);
    expect(saved.status).toBe("FAILED");
    expect(saved.token_id).toBeNull();
    expect(saved.last_error).toContain("reverted");
    expect(attempts(asset.id)).toEqual([{ tx_hash: txHash, status: "FAILED" }]);

    await (await collectibles.grantRole(role, minterAddress)).wait();
    const again = await mintAsset(r.actor, asset.id);
    expect(again.status).toBe("CONFIRMED");
    expect(again.txHash).not.toBe(txHash);
    expect(await collectibles.ownerOf(again.tokenId!)).toBe(r.wallet.address);
  });

  it("送出交易後伺服器重啟：依 claimId 與收據核對補記 CONFIRMED，不重送", async () => {
    const s = await playerWithWallet();
    const asset = membershipAsset(s.id);
    let txHash = "";
    await withManualMining(async () => {
      const pending = await mintAsset(s.actor, asset.id);
      expect(pending.status).toBe("PENDING");
      txHash = pending.txHash!;
      restartServer();
      await provider.send("evm_mine", []);
    });
    const before = await membership.totalMinted();
    const result = await reconcileAsset(s.actor, asset.id);
    expect(result.status).toBe("CONFIRMED");
    expect(result.txHash).toBe(txHash);
    expect(await membership.totalMinted()).toBe(before);
    expect(attempts(asset.id)).toEqual([{ tx_hash: txHash, status: "CONFIRMED" }]);
    expect(row(asset.id).confirmed_at).toBe(await blockTimeOf(txHash));
  });

  it("先上鏈、資料庫卻沒記到交易：再按鑄造時依 claimId 與事件補記，不會重複鑄造", async () => {
    const t = await playerWithWallet();
    const asset = membershipAsset(t.id);
    const receipt = await (await minterAs(membership).mint(asset.claim_id, t.wallet.address, tokenUriFor(asset))).wait();
    expect(row(asset.id)).toMatchObject({ status: "ELIGIBLE", tx_hash: null });
    const before = await membership.totalMinted();
    const result = await mintAsset(t.actor, asset.id);
    expect(result.status).toBe("CONFIRMED");
    expect(result.txHash).toBe(receipt.hash);
    expect(await membership.totalMinted()).toBe(before);
    expect(attempts(asset.id)).toEqual([{ tx_hash: receipt.hash, status: "RECONCILED" }]);
    // 補記時，確認時間是當初上鏈的區塊時間，不是補記的時間
    expect(row(asset.id).confirmed_at).toBe(await blockTimeOf(receipt.hash));
  });

  it("鏈上同一 claimId 的 NFT 不在綁定錢包：不標 CONFIRMED，也不重送交易", async () => {
    const u = await playerWithWallet();
    const asset = issueBadge(u.id);
    await (await minterAs(collectibles).mint(asset.claim_id, Wallet.createRandom().address, "ipfs://elsewhere")).wait();
    const before = await collectibles.totalMinted();
    for (let i = 0; i < 2; i += 1) {
      const result = await mintAsset(u.actor, asset.id);
      expect(result.status).toBe("FAILED");
    }
    const saved = row(asset.id);
    expect(saved.status).toBe("FAILED");
    expect(saved.token_id).toBeNull();
    expect(saved.last_error).toContain("不符");
    expect(await collectibles.totalMinted()).toBe(before);
  });

  it("交易被節點丟棄：核對後標示可重試，重新鑄造成功", async () => {
    const v = await playerWithWallet();
    const asset = issueBadge(v.id);
    let dropped = "";
    await withManualMining(async () => {
      const pending = await mintAsset(v.actor, asset.id);
      expect(pending.status).toBe("PENDING");
      dropped = pending.txHash!;
      expect(await provider.send("hardhat_dropTransaction", [dropped])).toBe(true);
      const result = await reconcileAsset(v.actor, asset.id);
      expect(result.status).toBe("FAILED");
      expect(row(asset.id).last_error).toContain("查無此交易");
    });
    const again = await mintAsset(v.actor, asset.id);
    expect(again.status).toBe("CONFIRMED");
    // 同一 nonce、同樣內容重新簽署時交易雜湊可能與被丟棄的相同；以收據與 ownerOf 為準
    expect((await provider.getTransactionReceipt(again.txHash!))?.status).toBe(1);
    expect(await collectibles.ownerOf(again.tokenId!)).toBe(v.wallet.address);
    expect(attempts(asset.id).at(-1)).toEqual({ tx_hash: again.txHash, status: "CONFIRMED" });
    // 失敗與重試的歷程保留在稽核紀錄
    expect(audits(asset.id)).toEqual(["NFT_MINT_SUBMITTED", "NFT_MINT_FAILED", "NFT_MINT_SUBMITTED", "NFT_MINT_CONFIRMED"]);
    expect(dropped).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("時間戳：送出與確認各記實際寫入的時間，確認時間記區塊時間", async () => {
    const w = await playerWithWallet();
    const asset = issueBadge(w.id);
    // 每取一次就前進 1 秒的時鐘：若各寫入點沿用同一個時間（舊寫法），下面的先後順序就不成立
    let t = Date.parse("2031-01-01T00:00:00.000Z");
    const clock = () => new Date((t += 1_000));
    const result = await mintAsset(w.actor, asset.id, clock);
    expect(result.status).toBe("CONFIRMED");

    const [attempt] = attemptTimes(asset.id);
    expect(attempt.status).toBe("CONFIRMED");
    expect(attempt.created_at < attempt.updated_at).toBe(true);
    expect(auditTimes(asset.id)).toEqual([
      { action: "NFT_MINT_SUBMITTED", created_at: attempt.created_at },
      { action: "NFT_MINT_CONFIRMED", created_at: attempt.updated_at },
    ]);
    // 確認時間不取伺服器時鐘，而是節點上的區塊時間
    expect(row(asset.id).confirmed_at).toBe(await blockTimeOf(result.txHash!));
  });

  it("查不到區塊時間時，確認時間改記伺服器確認當下的時間（不影響核對結果）", async () => {
    const x = await playerWithWallet();
    const asset = issueBadge(x.id);
    const serverProvider = getChainContext().provider;
    const realGetBlock = serverProvider.getBlock.bind(serverProvider);
    // 只讓「依區塊雜湊查區塊」失敗，其他查詢照常
    const isBlockHash = (tag: unknown) => typeof tag === "string" && /^0x[0-9a-f]{64}$/i.test(tag);
    const spy = vi
      .spyOn(serverProvider, "getBlock")
      .mockImplementation((tag, prefetch) => (isBlockHash(tag) ? Promise.reject(new Error("RPC 暫時無法使用")) : realGetBlock(tag, prefetch)));
    const confirmedAt = new Date("2031-06-01T12:00:00.000Z");
    try {
      const result = await mintAsset(x.actor, asset.id, () => confirmedAt);
      expect(result.status).toBe("CONFIRMED");
      expect(spy.mock.calls.some(([tag]) => isBlockHash(tag))).toBe(true);
    } finally {
      spy.mockRestore();
    }
    expect(row(asset.id).confirmed_at).toBe(confirmedAt.toISOString());
  });

  it("沒有綁定錢包不能鑄造", async () => {
    const p = await createPlayer();
    await expect(mintAsset({ id: p.id, role: "PLAYER" }, membershipAsset(p.id).id)).rejects.toMatchObject({ code: "WALLET_REQUIRED" });
  });
});

describe("API：鑄造／核對不接受前端指定任何鏈上資料", () => {
  it("帶 tokenId 等參數一律 400；只能操作自己的收藏；跨站請求被拒；管理員路由需要管理員", async () => {
    const w = await playerWithWallet();
    const other = await playerWithWallet();
    const asset = membershipAsset(w.id);
    const url = `/api/assets/${asset.id}/mint`;
    const params = ctx({ id: String(asset.id) });

    const withBody = await json(await mintRoute(makeReq("POST", url, { token: w.token, body: { tokenId: "999", to: other.wallet.address, txHash: "0x" + "ab".repeat(32) } }), params));
    expect(withBody.status).toBe(400);
    expect(row(asset.id).status).toBe("ELIGIBLE");
    expect((await json(await mintRoute(makeReq("POST", url, { token: other.token }), params))).status).toBe(404);
    expect((await json(await mintRoute(makeReq("POST", url, { token: w.token, origin: "https://evil.example" }), params))).status).toBe(403);
    expect((await json(await adminMintRoute(makeReq("POST", `/api/admin/assets/${asset.id}/mint`, { token: w.token }), params))).status).toBe(403);

    const minted = await json<MintOutcome>(await mintRoute(makeReq("POST", url, { token: w.token }), params));
    expect(minted.status).toBe(200);
    expect(minted.data.status).toBe("CONFIRMED");
    expect(await membership.ownerOf(minted.data.tokenId!)).toBe(w.wallet.address);

    const retry = await json(await adminMintRoute(makeReq("POST", `/api/admin/assets/${asset.id}/mint`, { token: admin.token }), params));
    expect(retry.status).toBe(409);
    const check = await json<MintOutcome>(await reconcileRoute(makeReq("POST", `/api/assets/${asset.id}/reconcile`, { token: w.token }), params));
    expect(check.status).toBe(200);
    expect(check.data.message).toContain("一致");
  });
});

describe("metadata、設定與 mock 遷移", () => {
  it("公開 metadata 是 ERC-721 JSON，只有收藏資訊、不含任何會員資料", async () => {
    const p = await createPlayer({ email: "privacy-check@example.test", name: "隱私測試玩家" });
    const res = await metadataRoute(new Request("http://localhost:3000/api/nft/metadata/membership-card.json"), { params: Promise.resolve({ slug: "membership-card.json" }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown> & { attributes: { trait_type: string }[] };
    expect(Object.keys(body).sort()).toEqual(["attributes", "description", "external_url", "image", "name"]);
    expect(body.attributes.map((a) => a.trait_type)).toEqual(["Asset Type", "Rarity", "Transferable", "Brand"]);
    const text = JSON.stringify(body);
    for (const secret of ["privacy-check@example.test", "隱私測試玩家", memberNumber(p.id), "@", "0x"]) expect(text).not.toContain(secret);

    const badge = await metadataRoute(new Request("http://localhost:3000/api/nft/metadata/badge-adventurer"), { params: Promise.resolve({ slug: "badge-adventurer" }) });
    expect(badge.status).toBe(200);
    for (const slug of ["item-not-a-product", "..%2F..%2Fdata", "membership-card.json.json"]) {
      const missing = await metadataRoute(new Request(`http://localhost:3000/api/nft/metadata/${slug}`), { params: Promise.resolve({ slug }) });
      expect(missing.status).toBe(404);
    }
  });

  it("前端只拿得到非秘密設定（沒有 minter 私鑰）", () => {
    const pub = getPublicNftConfig();
    expect(pub).toMatchObject({ mode: "chain", chainId: LOCAL_CHAIN_ID, configured: true, rpcUrlForWallet: chain.url });
    const text = JSON.stringify(pub).toLowerCase();
    expect(text).not.toContain(hardhatAccount(1).privateKey.slice(2).toLowerCase());
    expect(text).not.toContain("private");
  });

  it("mock → chain 需明確遷移：保留 MOCK 編號（不是 tokenId），改為待鑄造後才能鑄造", async () => {
    const m = await playerWithWallet();
    process.env.NFT_MODE = "mock";
    const mock = issueBadge(m.id);
    expect(errorOf(() => migrateMockAssetsToEligible(null)).code).toBe("NFT_MOCK_MODE");
    process.env.NFT_MODE = "chain";
    expect(mock).toMatchObject({ status: "MOCK_ISSUED", claim_id: null });
    expect(mock.mock_id).toMatch(/^MOCK-BDG-\d{6}$/);
    await expect(mintAsset(m.actor, mock.id)).rejects.toMatchObject({ code: "MOCK_ASSET" });

    expect(migrateMockAssetsToEligible(null).migrated).toBe(1);
    const migrated = row(mock.id);
    expect(migrated).toMatchObject({ status: "ELIGIBLE", mock_id: mock.mock_id });
    expect(migrated.claim_id).toMatch(/^0x[0-9a-f]{64}$/);
    const minted = await mintAsset(m.actor, mock.id);
    expect(minted.status).toBe("CONFIRMED");
    expect(minted.tokenId).not.toBe(mock.mock_id);
    expect(row(mock.id).mock_id).toBe(mock.mock_id);
  });
});

describe("本機鏈重置後的核對（最後執行：會回復鏈上狀態）", () => {
  it("資料庫為 CONFIRMED 但鏈上查無：核對畫面標示不一致，核對後改回待鑄造並可重新鑄造", async () => {
    const z = await playerWithWallet();
    const asset = issueBadge(z.id);
    const snapshot = await provider.send("evm_snapshot", []);
    const minted = await mintAsset(z.actor, asset.id);
    expect(minted.status).toBe("CONFIRMED");
    await provider.send("evm_revert", [snapshot]);
    restartServer();

    const inspection = await inspectAsset(z.actor, asset.id);
    expect(inspection.verified).toBe(false);
    expect(inspection.mismatch).toBe(true);
    const result = await reconcileAsset(z.actor, asset.id);
    expect(result.status).toBe("ELIGIBLE");
    expect(row(asset.id)).toMatchObject({ status: "ELIGIBLE", token_id: null, tx_hash: null });
    const again = await mintAsset(z.actor, asset.id);
    expect(again.status).toBe("CONFIRMED");
    expect(await collectibles.ownerOf(again.tokenId!)).toBe(z.wallet.address);
  });
});
