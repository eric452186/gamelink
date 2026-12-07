"use client";

import { Hammer, RefreshCw, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, LinkButton } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import type { AssetStatus } from "@/lib/domain/catalog";

type Outcome = { status: AssetStatus; message: string; tokenId: string | null; txHash: string | null; explorerTxUrl: string | null };
type Notice = { tone: "success" | "info" | "error" | "warning"; text: string };

interface Props {
  assetId: number;
  status: AssetStatus;
  /** player：/api/assets；admin：/api/admin/assets */
  scope: "player" | "admin";
  walletBound: boolean;
  size?: "sm" | "md";
}

/**
 * 鑄造／核對按鈕。請求本身不帶任何參數：收件錢包、tokenURI、claimId 都由伺服器決定，
 * 成功與否以伺服器核對收據、事件與 ownerOf 的結果為準。
 */
export function NftActions({ assetId, status, scope, walletBound, size = "sm" }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<"mint" | "reconcile" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const base = scope === "admin" ? `/api/admin/assets/${assetId}` : `/api/assets/${assetId}`;

  if (status === "MOCK_ISSUED") return null;
  const canMint = status === "ELIGIBLE" || status === "FAILED";
  const canReconcile = status !== "ELIGIBLE";

  async function run(action: "mint" | "reconcile") {
    setBusy(action);
    setNotice(null);
    const res = await apiFetch<Outcome>(`${base}/${action}`, { method: "POST" });
    setBusy(null);
    if (!res.ok) {
      setNotice({ tone: "error", text: res.message });
    } else {
      const s = res.data.status;
      setNotice({ tone: s === "CONFIRMED" ? "success" : s === "FAILED" ? "warning" : "info", text: res.data.message });
    }
    router.refresh();
  }

  return (
    <div className="space-y-2" data-testid={`nft-actions-${assetId}`}>
      <div className="flex flex-wrap gap-2">
        {canMint ? (
          walletBound ? (
            <Button size={size} onClick={() => run("mint")} loading={busy === "mint"} disabled={busy !== null} data-testid={`mint-${assetId}`}>
              <Hammer className="size-4" aria-hidden />
              {status === "FAILED" ? (scope === "admin" ? "重試鑄造" : "重新鑄造") : "鑄造 NFT"}
            </Button>
          ) : scope === "player" ? (
            <LinkButton href="/profile#wallet" size={size} variant="secondary">
              <Wallet className="size-4" aria-hidden /> 先綁定錢包
            </LinkButton>
          ) : (
            <span className="text-xs text-muted">會員尚未綁定錢包</span>
          )
        ) : null}
        {canReconcile ? (
          <Button
            size={size}
            variant="secondary"
            onClick={() => run("reconcile")}
            loading={busy === "reconcile"}
            disabled={busy !== null}
            data-testid={`reconcile-${assetId}`}
          >
            <RefreshCw className="size-4" aria-hidden /> 核對鏈上狀態
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className="text-xs text-neon-soft">
        {busy === "mint" ? "鑄造中：伺服器送出交易並等待區塊確認…" : busy === "reconcile" ? "向節點查詢 claimId、交易收據與 ownerOf…" : ""}
      </p>
      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
    </div>
  );
}
