"use client";

/**
 * 瀏覽器錢包（EIP-1193，例如 MetaMask）的最小封裝。
 * 只做：連接（必要時重新連線）帳戶、切換／新增鏈、personal_sign 簽一段文字訊息。
 * 不會送出交易、不要求也無法取得私鑰或助記詞。
 */
export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
}

export function getInjectedWallet(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  return eth && typeof eth.request === "function" ? eth : null;
}

export const toHexChainId = (id: number): string => `0x${id.toString(16)}`;

export function parseChainId(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value !== "string") return null;
  const n = value.startsWith("0x") ? Number.parseInt(value, 16) : Number.parseInt(value, 10);
  return Number.isSafeInteger(n) ? n : null;
}

/** personal_sign 需要 0x 開頭的 UTF-8 位元組十六進位字串 */
export function utf8ToHex(message: string): string {
  let hex = "0x";
  for (const b of new TextEncoder().encode(message)) hex += b.toString(16).padStart(2, "0");
  return hex;
}

function errorCode(e: unknown): number | undefined {
  const err = e as { code?: unknown; data?: { originalError?: { code?: unknown } } };
  // 部分錢包（例如 MetaMask Mobile）會把原始錯誤包成 -32603，真正的代碼在 data.originalError.code
  const inner = err?.data?.originalError?.code;
  if (typeof inner === "number") return inner;
  return typeof err?.code === "number" ? err.code : undefined;
}

function rawMessage(e: unknown): string | null {
  const msg = (e as { message?: unknown })?.message;
  return typeof msg === "string" && msg ? msg.slice(0, 160) : null;
}

export function walletErrorMessage(e: unknown): string {
  switch (errorCode(e)) {
    case 4001:
      return "你已在錢包中取消這個操作。";
    case -32002:
      return "錢包已有一個等待中的請求，請打開錢包擴充功能完成或取消後再試。";
    case 4100: {
      // 附上錢包原始回應，方便判斷是網站、帳戶還是網路沒有授權
      const raw = rawMessage(e);
      return `錢包拒絕本網站或這個帳戶的請求。請打開錢包，在「已連線的網站」把本網站中斷連線，再按一次綁定。${raw ? `（錢包回應：${raw}）` : ""}`;
    }
    case 4902:
      return "錢包尚未加入這條鏈，請依 README 手動新增網路。";
    default:
      return rawMessage(e) ?? "錢包操作失敗，請再試一次。";
  }
}

/** 錢包回傳的第一個帳戶（eth_requestAccounts／eth_accounts 的結果）；沒有就丟錯。 */
export function firstAccount(value: unknown): string {
  const account = Array.isArray(value) ? value.find((a): a is string => typeof a === "string" && a.length > 0) : undefined;
  if (!account) throw new Error("錢包沒有回傳任何帳戶。");
  return account;
}

/** EIP-1193 的 4200（不支援的方法）或 JSON-RPC 的 -32601（方法不存在） */
function isUnsupportedMethod(e: unknown): boolean {
  const code = errorCode(e);
  return code === 4200 || code === -32601;
}

/**
 * 重新連線錢包，回傳使用者這次授權的帳戶。
 * 先撤銷本網站的帳戶授權（等同在錢包中「中斷連線」），再以 eth_requestAccounts 重新請求連線，
 * 讓錢包重新詢問要授權的帳戶與網路；錢包不支援撤銷時，改用 wallet_requestPermissions 重新選擇帳戶。
 */
export async function reconnectWallet(wallet: Eip1193Provider): Promise<string> {
  try {
    await wallet.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
  } catch (e) {
    if (!isUnsupportedMethod(e)) throw e;
    await wallet.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
    return firstAccount(await wallet.request({ method: "eth_accounts" }));
  }
  return firstAccount(await wallet.request({ method: "eth_requestAccounts" }));
}

export type SignStep = "signing" | "reconnecting";

/**
 * 以 personal_sign 簽一段文字訊息；簽名（或簽名前的準備）回 4100「網站或帳戶未授權」時，自動重新連線一次再簽。
 *
 * 實測 MetaMask（新版依網站與網路分別授權）：網站以 wallet_addEthereumChain 新增網路後，
 * eth_accounts 仍列出帳戶，但在新網路上 personal_sign 回 4100；在錢包中把網站中斷連線、再重新連線即可恢復。
 * 這裡以程式做同樣的事。`prepare` 在每次簽名前執行（確認鏈、向伺服器取得綁定該帳戶的新訊息），
 * 因為重新連線時使用者可能改選其他帳戶，舊訊息裡的地址就不對了。
 */
export async function signWithReconnect<T extends { message: string }>(
  wallet: Eip1193Provider,
  account: string,
  prepare: (account: string) => Promise<T>,
  onStep?: (step: SignStep) => void,
): Promise<{ account: string; prepared: T; signature: string }> {
  const attempt = async (signer: string) => {
    const prepared = await prepare(signer);
    onStep?.("signing");
    const signature = await wallet.request({ method: "personal_sign", params: [utf8ToHex(prepared.message), signer] });
    if (typeof signature !== "string") throw new Error("錢包沒有回傳簽名。");
    return { account: signer, prepared, signature };
  };
  try {
    return await attempt(account);
  } catch (e) {
    if (errorCode(e) !== 4100) throw e;
  }
  onStep?.("reconnecting");
  return attempt(await reconnectWallet(wallet));
}

/** 確保錢包在指定的鏈上；本機 Hardhat 不在錢包預設清單時，提供 RPC 讓錢包新增網路。 */
export async function ensureWalletChain(
  wallet: Eip1193Provider,
  target: { chainId: number; chainName: string; rpcUrl: string | null },
): Promise<void> {
  const current = parseChainId(await wallet.request({ method: "eth_chainId" }));
  if (current === target.chainId) return;
  try {
    await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: toHexChainId(target.chainId) }] });
  } catch (e) {
    if (errorCode(e) !== 4902 || !target.rpcUrl) throw e;
    await wallet.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: toHexChainId(target.chainId),
          chainName: `GameLink ${target.chainName}`,
          rpcUrls: [target.rpcUrl],
          nativeCurrency: { name: "Test ETH", symbol: "ETH", decimals: 18 },
        },
      ],
    });
  }
  const after = parseChainId(await wallet.request({ method: "eth_chainId" }));
  if (after !== target.chainId) throw new Error(`錢包目前在 chain ID ${after ?? "未知"}，請手動切換到 ${target.chainId}。`);
}
