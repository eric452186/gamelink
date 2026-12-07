"use client";

import { BellRing, CheckCheck, TicketPercent } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, EmptyState, cx } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client/api";
import type { NotificationView } from "@/lib/services/campaigns";
import { formatDate, formatDateTime } from "@/lib/time";

const COUPON_BADGE = {
  AVAILABLE: { tone: "gold", text: "九折券可使用" },
  USED: { tone: "success", text: "券已使用" },
  EXPIRED: { tone: "neutral", text: "券已過期" },
} as const;

/** 站內通知（行銷活動快照）：標記已讀、記錄點擊並前往商城使用優惠券。 */
export function NotificationList({ items }: { items: NotificationView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function mark(id: number, kind: "read" | "click") {
    setBusy(id);
    setError(null);
    const res = await apiFetch<{ id: number }>(`/api/notifications/${id}/${kind}`, { method: "POST", body: {} });
    setBusy(null);
    if (!res.ok) {
      setError(res.message);
      return false;
    }
    router.refresh();
    return true;
  }

  if (items.length === 0) {
    return <EmptyState icon={<BellRing className="size-6" aria-hidden />} title="目前沒有通知" description="營運團隊發送的活動與優惠會出現在這裡。" />;
  }

  return (
    <div>
      <ul className="space-y-3">
        {items.map((n) => (
          <li
            key={n.id}
            className={cx("rounded-xl border p-4", n.readAt ? "border-line bg-night-2/40" : "border-brand/40 bg-brand/10")}
            data-testid="notification"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium text-ink">
                  {!n.readAt ? <span className="size-2 rounded-full bg-neon" aria-label="未讀" /> : null}
                  {n.title}
                </p>
                <p className="mt-1 text-sm text-muted">{n.message}</p>
                <p className="mt-1 text-xs text-slate-500">{formatDateTime(n.deliveredAt)}</p>
              </div>
              {n.coupon ? (
                <Badge tone={COUPON_BADGE[n.coupon.status].tone}>
                  <TicketPercent className="size-3.5" aria-hidden />
                  {COUPON_BADGE[n.coupon.status].text}
                </Badge>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {n.coupon?.status === "AVAILABLE" ? (
                <>
                  <Button
                    size="sm"
                    variant="gold"
                    loading={busy === n.id}
                    onClick={async () => {
                      if (await mark(n.id, "click")) router.push("/shop?pay=TWD");
                    }}
                  >
                    前往商城使用（NT$ 商品九折）
                  </Button>
                  <span className="text-xs text-muted">有效至 {formatDate(n.coupon.expiresAt)}；VIP 已享 9 折，券不可疊加</span>
                </>
              ) : null}
              {!n.readAt ? (
                <Button size="sm" variant="ghost" loading={busy === n.id} onClick={() => mark(n.id, "read")}>
                  <CheckCheck className="size-4" aria-hidden /> 標記已讀
                </Button>
              ) : (
                <span className="text-xs text-slate-500">已讀於 {formatDateTime(n.readAt)}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
