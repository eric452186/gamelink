"use client";

import { Check, Gift, Swords } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, LinkButton } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import type { ClaimResult, TaskStatus } from "@/lib/services/tasks";

/**
 * 任務的領取按鈕／狀態。獎勵金額由伺服器決定，前端只送出任務代碼。
 * 訊息狀態保留在此元件中，router.refresh() 之後仍會顯示結果。
 */
export function TaskActions({
  code,
  status,
  actionHref,
  pendingLabel = "尚未達成",
}: {
  code: string;
  status: TaskStatus;
  actionHref?: string;
  pendingLabel?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function claim() {
    setPending(true);
    setMessage(null);
    const res = await apiFetch<ClaimResult>(`/api/tasks/${code}/claim`, { method: "POST", body: {} });
    setPending(false);
    if (!res.ok) {
      setMessage({ tone: "error", text: res.message });
      router.refresh();
      return;
    }
    const d = res.data;
    const parts = [`+${d.pointsAwarded} 積分、+${d.xpAwarded} XP（目前 ${d.pointsAfter.toLocaleString("zh-TW")} 積分）`];
    if (d.leveledUp) parts.push(`恭喜升級為「${d.levelAfter}」！`);
    if (d.issuedAsset) parts.push(`獲得「${d.issuedAsset.title}」資格，已放入收藏庫`);
    setMessage({ tone: "success", text: parts.join("｜") });
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      {status === "CLAIMED" ? (
        <Badge tone="success">
          <Check className="size-3.5" aria-hidden /> 已領取
        </Badge>
      ) : status === "CLAIMABLE" ? (
        <Button size="sm" variant="gold" loading={pending} onClick={claim} data-testid={`claim-${code}`}>
          <Gift className="size-4" aria-hidden /> 領取獎勵
        </Button>
      ) : actionHref ? (
        <LinkButton size="sm" variant="secondary" href={actionHref}>
          <Swords className="size-4" aria-hidden /> 前往挑戰
        </LinkButton>
      ) : (
        <Badge>{pendingLabel}</Badge>
      )}
      <p aria-live="polite" className={message?.tone === "error" ? "text-xs text-rose-300" : "text-xs text-emerald-300"}>
        {message?.text}
      </p>
    </div>
  );
}
