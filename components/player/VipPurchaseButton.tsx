"use client";

import { Crown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Alert, Button } from "@/components/ui/primitives";
import { apiFetch, newIdempotencyKey } from "@/lib/client/api";
import { VIP_PLAN } from "@/lib/domain/catalog";
import type { PurchaseResult } from "@/lib/services/shop";
import { formatDateTime } from "@/lib/time";

/** VIP 月卡（模擬付款、不自動扣款）。續期從 max(現在, 到期日) 加 30 天，由伺服器計算。 */
export function VipPurchaseButton({ active, expiresAt }: { active: boolean; expiresAt: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<PurchaseResult | null>(null);
  const keyRef = useRef("");

  async function confirm() {
    setPending(true);
    setError(null);
    const res = await apiFetch<PurchaseResult>("/api/orders", { body: { kind: "VIP", idempotencyKey: keyRef.current } });
    setPending(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setDone(res.data);
    router.refresh();
  }

  return (
    <>
      <Button
        variant="gold"
        onClick={() => {
          keyRef.current = newIdempotencyKey();
          setError(null);
          setDone(null);
          setOpen(true);
        }}
        data-testid="open-vip"
      >
        <Crown className="size-4" aria-hidden />
        {active ? "續訂 VIP 30 天" : `開通 VIP（NT$${VIP_PLAN.priceTwd}／30 天）`}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        dismissible={!pending}
        title={done ? "VIP 已生效" : active ? "續訂 VIP 月卡" : "開通 VIP 月卡"}
        description={done ? undefined : "期末專題展示：模擬新台幣付款，不會實際扣款，也不會自動續扣。"}
        footer={
          done ? (
            <Button onClick={() => setOpen(false)}>完成</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
                取消
              </Button>
              <Button variant="gold" loading={pending} onClick={confirm} data-testid="confirm-vip">
                確認模擬付款 NT${VIP_PLAN.priceTwd}
              </Button>
            </>
          )
        }
      >
        {done ? (
          <Alert tone="success" title={`訂單 #${done.order.id}`}>
            VIP 到期日：{formatDateTime(done.vipExpiresAt)}。NT$ 商品結帳自動 9 折。
          </Alert>
        ) : (
          <div className="space-y-3 text-sm text-muted">
            <ul className="list-disc space-y-1 pl-5">
              <li>所有 NT$ 商品 9 折（整數四捨五入），與優惠券不疊加。</li>
              <li>VIP 是獨立付費方案，不改變忠誠等級；VIP 方案本身不回饋積分。</li>
              <li>
                {active && expiresAt
                  ? `目前到期日 ${formatDateTime(expiresAt)}，續訂後再延長 ${VIP_PLAN.days} 天。`
                  : `從付款當下起算 ${VIP_PLAN.days} 天。`}
              </li>
            </ul>
            {error ? <Alert tone="error">{error}</Alert> : null}
          </div>
        )}
      </Dialog>
    </>
  );
}
