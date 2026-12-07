"use client";

import { PenLine, ShieldCheck, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, Badge, Button } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import { ensureWalletChain, firstAccount, getInjectedWallet, parseChainId, signWithReconnect, walletErrorMessage } from "@/lib/client/eip1193";

type Step = "idle" | "connecting" | "switching" | "challenge" | "signing" | "reconnecting" | "verifying";
const STEP_TEXT: Record<Exclude<Step, "idle">, string> = {
  connecting: "等待錢包授權連線…",
  switching: "切換到指定的鏈…",
  challenge: "向伺服器取得一次性簽名訊息…",
  signing: "請在錢包中確認簽名（只簽文字訊息，不是交易）…",
  reconnecting: "錢包拒絕這個網站簽名，正在重新連線：請在錢包中選擇帳戶並允許連線…",
  verifying: "伺服器驗證簽名中…",
};

const noopSubscribe = () => () => {};

interface Props {
  chainId: number;
  chainName: string;
  rpcUrlForWallet: string | null;
  boundAddress: string | null;
  /** 已有鑄造中／已上鏈的 NFT 時不可更換錢包 */
  locked: boolean;
}

/** 以錢包簽名（EIP-4361 格式的文字訊息）綁定錢包；伺服器驗證 nonce、地址、domain、chain ID 與有效期。 */
export function WalletPanel({ chainId, chainName, rpcUrlForWallet, boundAddress, locked }: Props) {
  const router = useRouter();
  // 伺服器端渲染時不知道有沒有錢包擴充功能：null＝尚未偵測
  const hasWallet = useSyncExternalStore(
    noopSubscribe,
    () => getInjectedWallet() !== null,
    () => null,
  );
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [live, setLive] = useState<{ account: string | null; chainId: number | null } | null>(null);

  useEffect(() => {
    const wallet = getInjectedWallet();
    if (!wallet?.on) return;
    const onAccounts = (...args: unknown[]) => {
      const list = Array.isArray(args[0]) ? (args[0] as unknown[]) : [];
      setLive((prev) => ({ account: typeof list[0] === "string" ? list[0] : null, chainId: prev?.chainId ?? null }));
    };
    const onChain = (...args: unknown[]) => setLive((prev) => ({ account: prev?.account ?? null, chainId: parseChainId(args[0]) }));
    wallet.on("accountsChanged", onAccounts);
    wallet.on("chainChanged", onChain);
    return () => {
      wallet.removeListener?.("accountsChanged", onAccounts);
      wallet.removeListener?.("chainChanged", onChain);
    };
  }, []);

  async function bind() {
    const wallet = getInjectedWallet();
    if (!wallet) return;
    setError(null);
    setSuccess(null);
    try {
      setStep("connecting");
      const account = firstAccount(await wallet.request({ method: "eth_requestAccounts" }));

      // 每次簽名前（包括錢包回 4100、自動重新連線之後）都重新確認鏈，並取得綁定該帳戶的新訊息
      const prepare = async (signer: string) => {
        setStep("switching");
        await ensureWalletChain(wallet, { chainId, chainName, rpcUrl: rpcUrlForWallet });
        setLive({ account: signer, chainId });

        setStep("challenge");
        const challenge = await apiFetch<{ nonce: string; message: string; address: string }>("/api/wallet/nonce", { body: { address: signer, chainId } });
        if (!challenge.ok) throw new Error(challenge.message);
        return challenge.data;
      };
      const { prepared, signature } = await signWithReconnect(wallet, account, prepare, setStep);

      setStep("verifying");
      const verified = await apiFetch<{ walletAddress: string }>("/api/wallet/verify", { body: { nonce: prepared.nonce, signature } });
      if (!verified.ok) throw new Error(verified.message);
      setSuccess(`已綁定 ${verified.data.walletAddress}，現在可以到收藏庫鑄造 NFT。`);
      router.refresh();
    } catch (e) {
      setError(walletErrorMessage(e));
    } finally {
      setStep("idle");
    }
  }

  const busy = step !== "idle";
  const wrongChain = live?.chainId != null && live.chainId !== chainId;

  return (
    <div className="space-y-3 text-sm" data-testid="wallet-panel">
      {boundAddress ? (
        <div className="space-y-1.5">
          <Badge tone="success">已綁定</Badge>
          <p className="font-mono text-xs break-all text-ink" data-testid="bound-wallet">
            {boundAddress}
          </p>
          <p className="text-xs text-muted">鑄造的 NFT 會送到這個錢包。</p>
        </div>
      ) : (
        <p className="text-muted">尚未綁定錢包。綁定後才能把收藏鑄造成 {chainName}（chain ID {chainId}）上的 NFT。</p>
      )}

      {live?.account ? (
        <p className="text-xs text-muted">
          錢包目前帳戶：<span className="font-mono break-all text-ink">{live.account}</span>
          {wrongChain ? <span className="block text-amber-200">錢包已切換到 chain ID {live.chainId}，綁定或查看 NFT 前請切回 {chainId}。</span> : null}
        </p>
      ) : null}

      {hasWallet === false ? (
        <Alert tone="warning" title="沒有偵測到瀏覽器錢包">
          請安裝 MetaMask 等支援 EIP-1193 的錢包擴充功能，並建立一個只用於測試的獨立錢包後重新整理頁面。
        </Alert>
      ) : locked ? (
        <Alert tone="info">你已有鑄造中或已上鏈的 NFT，原型版本不提供更換綁定錢包。</Alert>
      ) : (
        <Button onClick={bind} loading={busy} disabled={hasWallet !== true} variant={boundAddress ? "secondary" : "primary"} data-testid="bind-wallet">
          {boundAddress ? <PenLine className="size-4" aria-hidden /> : <Wallet className="size-4" aria-hidden />}
          {boundAddress ? "更換綁定錢包（重新簽名）" : "連接錢包並簽名綁定"}
        </Button>
      )}

      <p role="status" aria-live="polite" className="min-h-5 text-xs text-neon-soft">
        {busy ? STEP_TEXT[step as Exclude<Step, "idle">] : ""}
      </p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}

      <div className="flex gap-2 rounded-xl border border-line bg-night-2/50 p-3 text-xs text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden />
        <p>
          簽名只證明你擁有這個錢包：不會送出交易、不花 gas。訊息綁定本網站網域、chain ID、一次性 nonce 與 5 分鐘有效期。GameLink 不會要求私鑰或助記詞；請使用獨立測試錢包，不要用存有真實資產的主錢包。
        </p>
      </div>
    </div>
  );
}
