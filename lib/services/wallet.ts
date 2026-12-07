import { createHash, randomBytes } from "node:crypto";
import { getAddress, verifyMessage } from "ethers";
import { getAppOrigin, getChainConfig, getNftMode } from "@/lib/config";
import { getDb, writeTx, type DB } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { audit, memberNumber } from "./users";

/**
 * 錢包綁定（nonce challenge，只在 NFT_MODE=chain 開放）：
 * - 伺服器產生 EIP-4361（Sign-In with Ethereum）格式的訊息，綁定 domain、URI、chain ID、地址、會員編號、
 *   一次性 nonce 與 5 分鐘有效期；資料庫只存 nonce 的 SHA-256 雜湊與完整訊息。
 * - 玩家用錢包 personal_sign 簽名（不會產生交易或費用）；伺服器以 ecrecover 驗證簽名者 = 預期地址。
 * - nonce 一經嘗試驗證即作廢，不能重放；同一使用者產生新 challenge 時舊的一併作廢。
 * - 永遠不要求、也不接收私鑰或助記詞。
 */

export const WALLET_CHALLENGE_TTL_MS = 5 * 60 * 1000;

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

function assertChainMode(): void {
  if (getNftMode() !== "chain") {
    throw Errors.rule(409, "NFT_MOCK_MODE", "目前為模擬模式（NFT_MODE=mock），不需要也不開放綁定錢包。");
  }
}

function hasOnChainAssets(db: DB, userId: number): boolean {
  return Boolean(db.prepare("SELECT 1 FROM assets WHERE user_id = ? AND status IN ('PENDING', 'CONFIRMED') LIMIT 1").get(userId));
}

/** 檢查地址能否綁到此使用者（唯一性、已有鏈上資產時不可更換）。 */
function assertBindable(db: DB, userId: number, address: string): void {
  const lower = address.toLowerCase();
  const other = db.prepare("SELECT id FROM users WHERE wallet_address = ? AND id <> ?").get(lower, userId);
  if (other) throw Errors.conflict("WALLET_TAKEN", "此錢包已綁定其他 GameLink 帳號。");
  const current = db.prepare("SELECT wallet_address FROM users WHERE id = ?").pluck().get(userId) as string | null | undefined;
  if (current && current !== lower && hasOnChainAssets(db, userId)) {
    throw Errors.conflict("WALLET_LOCKED", "你已有鑄造中或已上鏈的 NFT，原型版本不允許更換綁定錢包。");
  }
}

export function walletChallengeMessage(input: {
  host: string;
  origin: string;
  address: string;
  chainId: number;
  nonce: string;
  memberNo: string;
  issuedAt: Date;
  expiresAt: Date;
}): string {
  return [
    `${input.host} wants you to sign in with your Ethereum account:`,
    input.address,
    "",
    `綁定錢包到 GameLink 會員 ${input.memberNo}。此簽名只用來證明你擁有這個錢包，不會送出交易，也不會花費任何費用。`,
    "",
    `URI: ${input.origin}`,
    "Version: 1",
    `Chain ID: ${input.chainId}`,
    `Nonce: ${input.nonce}`,
    `Issued At: ${input.issuedAt.toISOString()}`,
    `Expiration Time: ${input.expiresAt.toISOString()}`,
  ].join("\n");
}

export interface WalletChallenge {
  nonce: string;
  message: string;
  address: string;
  chainId: number;
  expiresAt: string;
}

/**
 * 建立簽名 challenge。
 * @param requestHost 瀏覽器實際連線的 host（用來確認與 APP_ORIGIN 一致，避免在錯誤網域簽名）
 */
export function createWalletChallenge(
  userId: number,
  input: { address: string; chainId: number },
  requestHost: string | null,
  now: Date = new Date(),
): WalletChallenge {
  assertChainMode();
  const origin = getAppOrigin();
  const host = new URL(origin).host;
  if (requestHost && requestHost.toLowerCase() !== host.toLowerCase()) {
    throw Errors.badRequest(`請使用 ${origin} 開啟網站後再綁定錢包（簽名訊息會綁定這個網域）。`);
  }
  const { chainId } = getChainConfig();
  if (input.chainId !== chainId) {
    throw Errors.badRequest(`錢包目前在 chain ID ${input.chainId}，請先切換到 chain ID ${chainId}。`);
  }
  let address: string;
  try {
    address = getAddress(input.address);
  } catch {
    throw Errors.badRequest("錢包地址格式錯誤");
  }
  const db = getDb();
  assertBindable(db, userId, address);

  const nonce = randomBytes(16).toString("hex");
  const expiresAt = new Date(now.getTime() + WALLET_CHALLENGE_TTL_MS);
  const message = walletChallengeMessage({ host, origin, address, chainId, nonce, memberNo: memberNumber(userId), issuedAt: now, expiresAt });
  writeTx(db, () => {
    // 只保留最新的一個 challenge（切換錢包時必須重新簽名）
    db.prepare("UPDATE wallet_nonces SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(now.toISOString(), userId);
    db.prepare(
      "INSERT INTO wallet_nonces (nonce_hash, user_id, expected_address, chain_id, message, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(sha256(nonce), userId, address.toLowerCase(), chainId, message, expiresAt.toISOString(), now.toISOString());
  });
  return { nonce, message, address, chainId, expiresAt: expiresAt.toISOString() };
}

type NonceRow = { id: number; user_id: number; expected_address: string; chain_id: number; message: string; expires_at: string; used_at: string | null };

/** 驗證簽名並綁定錢包。nonce 一經使用即作廢（不論成功與否），不能重放。 */
export function verifyWalletChallenge(userId: number, input: { nonce: string; signature: string }, now: Date = new Date()): { walletAddress: string } {
  assertChainMode();
  const db = getDb();
  const row = db.prepare("SELECT * FROM wallet_nonces WHERE nonce_hash = ? AND user_id = ?").get(sha256(input.nonce), userId) as NonceRow | undefined;
  if (!row) throw Errors.badRequest("找不到這個簽名請求，請重新連接錢包。");
  if (row.used_at) throw Errors.conflict("NONCE_USED", "這個簽名請求已使用過或已被新的請求取代，請重新簽名。");

  // 先作廢 nonce（單次使用），再做其他檢查
  const consumed = db.prepare("UPDATE wallet_nonces SET used_at = ? WHERE id = ? AND used_at IS NULL").run(now.toISOString(), row.id).changes;
  if (consumed !== 1) throw Errors.conflict("NONCE_USED", "這個簽名請求已使用過，請重新簽名。");

  if (Date.parse(row.expires_at) <= now.getTime()) throw Errors.badRequest("簽名請求已過期（5 分鐘），請重新連接錢包。");
  if (row.chain_id !== getChainConfig().chainId) throw Errors.badRequest("鏈設定已變更，請重新連接錢包。");

  let recovered: string;
  try {
    recovered = verifyMessage(row.message, input.signature).toLowerCase();
  } catch {
    throw Errors.badRequest("簽章格式錯誤");
  }
  if (recovered !== row.expected_address) throw Errors.badRequest("簽名者與要綁定的錢包地址不符。");

  return writeTx(db, () => {
    assertBindable(db, userId, recovered);
    db.prepare("UPDATE users SET wallet_address = ? WHERE id = ?").run(recovered, userId);
    audit(db, { actorId: userId, action: "WALLET_BOUND", targetType: "user", targetId: userId, metadata: { address: recovered, chainId: row.chain_id }, now });
    return { walletAddress: recovered };
  });
}

/** 取得目前使用者是否可更換錢包（已有鑄造中／已上鏈 NFT 時不可）。 */
export function walletChangeLocked(userId: number): boolean {
  return hasOnChainAssets(getDb(), userId);
}
