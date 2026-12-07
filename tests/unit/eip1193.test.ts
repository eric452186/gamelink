import { describe, expect, it, vi } from "vitest";
import { type Eip1193Provider, firstAccount, reconnectWallet, signWithReconnect, utf8ToHex, walletErrorMessage } from "@/lib/client/eip1193";

type Handler = (params: unknown) => unknown;

/**
 * 依方法回應的假錢包。回應可以是函式，或依序使用的函式陣列（模擬「第一次失敗、第二次成功」，用完後重複最後一個）。
 * 沒有列出的方法一律丟 4200（不支援），和 E2E 的測試錢包一樣。
 */
function fakeWallet(handlers: Record<string, Handler | Handler[]>) {
  const calls: { method: string; params?: unknown }[] = [];
  const counts: Record<string, number> = {};
  const wallet: Eip1193Provider = {
    async request({ method, params }) {
      calls.push({ method, params });
      const handler = handlers[method];
      if (!handler) throw Object.assign(new Error(`不支援 ${method}`), { code: 4200 });
      const n = (counts[method] = (counts[method] ?? 0) + 1);
      const fn = Array.isArray(handler) ? handler[Math.min(n, handler.length) - 1] : handler;
      return fn(params);
    },
  };
  return { wallet, calls, methods: () => calls.map((c) => c.method) };
}

const fail =
  (code: number, message = `錢包錯誤 ${code}`): Handler =>
  () => {
    throw Object.assign(new Error(message), { code });
  };

/** MetaMask 對「帳戶或方法未授權」的實際回應文字 */
const UNAUTHORIZED = "The requested account and/or method has not been authorized by the user.";

function challengeFor() {
  let n = 0;
  return vi.fn(async (account: string) => ({ message: `GameLink 綁定 ${account}`, nonce: `nonce-${++n}` }));
}

describe("signWithReconnect（綁定錢包的簽名流程）", () => {
  it("簽名成功時不重新連線，只準備一次訊息", async () => {
    const { wallet, calls, methods } = fakeWallet({ personal_sign: () => "0xsig" });
    const prepare = challengeFor();
    const steps: string[] = [];

    const result = await signWithReconnect(wallet, "0xaaa", prepare, (s) => steps.push(s));

    expect(result).toEqual({ account: "0xaaa", prepared: { message: "GameLink 綁定 0xaaa", nonce: "nonce-1" }, signature: "0xsig" });
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual(["personal_sign"]);
    expect(calls[0].params).toEqual([utf8ToHex("GameLink 綁定 0xaaa"), "0xaaa"]);
    expect(steps).toEqual(["signing"]);
  });

  it("4100：撤銷授權、重新連線，以新帳戶取得新訊息後再簽一次（實測 MetaMask 新增網路後的情況）", async () => {
    const { wallet, calls, methods } = fakeWallet({
      personal_sign: [fail(4100, UNAUTHORIZED), () => "0xsig2"],
      wallet_revokePermissions: () => null,
      eth_requestAccounts: () => ["0xbbb"],
    });
    const prepare = challengeFor();
    const steps: string[] = [];

    const result = await signWithReconnect(wallet, "0xaaa", prepare, (s) => steps.push(s));

    expect(methods()).toEqual(["personal_sign", "wallet_revokePermissions", "eth_requestAccounts", "personal_sign"]);
    expect(calls[1].params).toEqual([{ eth_accounts: {} }]);
    expect(prepare.mock.calls.map(([account]) => account)).toEqual(["0xaaa", "0xbbb"]);
    expect(calls[3].params).toEqual([utf8ToHex("GameLink 綁定 0xbbb"), "0xbbb"]);
    expect(result).toEqual({ account: "0xbbb", prepared: { message: "GameLink 綁定 0xbbb", nonce: "nonce-2" }, signature: "0xsig2" });
    expect(steps).toEqual(["signing", "reconnecting", "signing"]);
  });

  it("錢包把 4100 包在 data.originalError（外層 -32603）也能辨識", async () => {
    const wrapped: Handler = () => {
      throw { code: -32603, message: "Internal JSON-RPC error.", data: { originalError: { code: 4100, message: UNAUTHORIZED } } };
    };
    const { wallet, methods } = fakeWallet({
      personal_sign: [wrapped, () => "0xsig"],
      wallet_revokePermissions: () => null,
      eth_requestAccounts: () => ["0xaaa"],
    });

    await expect(signWithReconnect(wallet, "0xaaa", challengeFor())).resolves.toMatchObject({ signature: "0xsig" });
    expect(methods()).toEqual(["personal_sign", "wallet_revokePermissions", "eth_requestAccounts", "personal_sign"]);
  });

  it("準備階段（例如切換鏈）回 4100 也會重新連線", async () => {
    const { wallet, methods } = fakeWallet({
      personal_sign: () => "0xsig",
      wallet_revokePermissions: () => null,
      eth_requestAccounts: () => ["0xaaa"],
    });
    let first = true;
    const prepare = vi.fn(async (account: string) => {
      if (first) {
        first = false;
        throw Object.assign(new Error(UNAUTHORIZED), { code: 4100 });
      }
      return { message: `GameLink 綁定 ${account}` };
    });

    await expect(signWithReconnect(wallet, "0xaaa", prepare)).resolves.toMatchObject({ account: "0xaaa", signature: "0xsig" });
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(methods()).toEqual(["wallet_revokePermissions", "eth_requestAccounts", "personal_sign"]);
  });

  it("重新連線後仍是 4100：只重試一次，把錯誤交給呼叫端", async () => {
    const { wallet, methods } = fakeWallet({
      personal_sign: fail(4100, UNAUTHORIZED),
      wallet_revokePermissions: () => null,
      eth_requestAccounts: () => ["0xaaa"],
    });

    await expect(signWithReconnect(wallet, "0xaaa", challengeFor())).rejects.toMatchObject({ code: 4100 });
    expect(methods().filter((m) => m === "personal_sign")).toHaveLength(2);
    expect(methods().filter((m) => m === "wallet_revokePermissions")).toHaveLength(1);
  });

  it("使用者取消簽名（4001）不重新連線", async () => {
    const { wallet, methods } = fakeWallet({ personal_sign: fail(4001) });

    await expect(signWithReconnect(wallet, "0xaaa", challengeFor())).rejects.toMatchObject({ code: 4001 });
    expect(methods()).toEqual(["personal_sign"]);
  });

  it("伺服器錯誤（準備訊息失敗）不重新連線，也不要求簽名", async () => {
    const { wallet, methods } = fakeWallet({ personal_sign: () => "0xsig" });
    const prepare = vi.fn(async () => {
      throw new Error("這個錢包已綁定其他會員");
    });

    await expect(signWithReconnect(wallet, "0xaaa", prepare)).rejects.toThrow("這個錢包已綁定其他會員");
    expect(methods()).toEqual([]);
  });

  it("錢包沒有回傳字串簽名時丟錯", async () => {
    const { wallet } = fakeWallet({ personal_sign: () => null });
    await expect(signWithReconnect(wallet, "0xaaa", challengeFor())).rejects.toThrow("錢包沒有回傳簽名。");
  });
});

describe("reconnectWallet（中斷連線後重新連線）", () => {
  it("撤銷 eth_accounts 授權後以 eth_requestAccounts 重新請求連線", async () => {
    const { wallet, calls, methods } = fakeWallet({ wallet_revokePermissions: () => null, eth_requestAccounts: () => ["0xccc"] });

    await expect(reconnectWallet(wallet)).resolves.toBe("0xccc");
    expect(methods()).toEqual(["wallet_revokePermissions", "eth_requestAccounts"]);
    expect(calls[0].params).toEqual([{ eth_accounts: {} }]);
  });

  it.each([4200, -32601])("錢包不支援撤銷（%i）時改用 wallet_requestPermissions 重新選擇帳戶", async (code) => {
    const { wallet, calls, methods } = fakeWallet({
      wallet_revokePermissions: fail(code),
      wallet_requestPermissions: () => [{ parentCapability: "eth_accounts" }],
      eth_accounts: () => ["0xddd"],
    });

    await expect(reconnectWallet(wallet)).resolves.toBe("0xddd");
    expect(methods()).toEqual(["wallet_revokePermissions", "wallet_requestPermissions", "eth_accounts"]);
    expect(calls[1].params).toEqual([{ eth_accounts: {} }]);
  });

  it("撤銷時的其他錯誤（例如已有等待中的請求）直接丟出", async () => {
    const { wallet, methods } = fakeWallet({ wallet_revokePermissions: fail(-32002), eth_requestAccounts: () => ["0xccc"] });

    await expect(reconnectWallet(wallet)).rejects.toMatchObject({ code: -32002 });
    expect(methods()).toEqual(["wallet_revokePermissions"]);
  });

  it("使用者在重新連線視窗按取消（4001）", async () => {
    const { wallet } = fakeWallet({ wallet_revokePermissions: () => null, eth_requestAccounts: fail(4001) });
    await expect(reconnectWallet(wallet)).rejects.toMatchObject({ code: 4001 });
  });

  it("重新連線後錢包沒有回傳帳戶", async () => {
    const { wallet } = fakeWallet({ wallet_revokePermissions: () => null, eth_requestAccounts: () => [] });
    await expect(reconnectWallet(wallet)).rejects.toThrow("錢包沒有回傳任何帳戶。");
  });
});

describe("firstAccount 與 walletErrorMessage", () => {
  it("firstAccount 取第一個非空字串帳戶", () => {
    expect(firstAccount(["0xaaa", "0xbbb"])).toBe("0xaaa");
    expect(firstAccount([null, "", "0xbbb"])).toBe("0xbbb");
    expect(() => firstAccount([])).toThrow("錢包沒有回傳任何帳戶。");
    expect(() => firstAccount("0xaaa")).toThrow("錢包沒有回傳任何帳戶。");
  });

  it("4100 的提示說明如何手動恢復，並附上錢包原始回應", () => {
    const message = walletErrorMessage(Object.assign(new Error(UNAUTHORIZED), { code: 4100 }));
    expect(message).toContain("中斷連線");
    expect(message).toContain(UNAUTHORIZED);
  });

  it("包在 data.originalError 的錯誤代碼優先（MetaMask Mobile 的 4902 也會被包成 -32603）", () => {
    expect(walletErrorMessage({ code: -32603, data: { originalError: { code: 4001 } } })).toBe("你已在錢包中取消這個操作。");
    expect(walletErrorMessage({ code: -32603, data: { originalError: { code: 4902 } } })).toContain("尚未加入這條鏈");
  });
});
