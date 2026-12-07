"use client";

import { CircleCheck, Coins, CreditCard, Lock, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Alert, Badge, Button, LinkButton, cx } from "@/components/ui/primitives";
import { apiFetch, newIdempotencyKey } from "@/lib/client/api";
import { cashRewardPoints, discountedPrice, formatPrice, formatTwd } from "@/lib/domain/catalog";
import type { CouponView, PurchaseResult, ShopProduct } from "@/lib/services/shop";
import { formatDate } from "@/lib/time";

/**
 * 購買／兌換確認。畫面上的金額只是預覽：實際價格、折扣、積分與庫存一律由伺服器重新計算。
 * idempotencyKey 在每次開啟確認視窗時產生，重試沿用同一把，避免雙重扣款。
 */
export function PurchaseButton({
  product,
  coupons,
  vipActive,
  points,
}: {
  product: ShopProduct;
  coupons: CouponView[];
  vipActive: boolean;
  points: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [couponId, setCouponId] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<PurchaseResult | null>(null);
  const keyRef = useRef<string>("");

  const isPoints = product.priceType === "POINTS";
  const useVip = !isPoints && vipActive;
  const useCoupon = !isPoints && !vipActive && couponId !== null;
  const paid = isPoints ? product.priceAmount : useVip || useCoupon ? discountedPrice(product.priceAmount) : product.priceAmount;
  const reward = isPoints ? 0 : cashRewardPoints(paid);

  function openDialog() {
    keyRef.current = newIdempotencyKey();
    setCouponId(null);
    setError(null);
    setDone(null);
    setOpen(true);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    const res = await apiFetch<PurchaseResult>("/api/orders", {
      body: { kind: "PRODUCT", productId: product.id, idempotencyKey: keyRef.current, couponId: useCoupon ? couponId : null },
    });
    setPending(false);
    if (!res.ok) {
      setError(res.message);
      router.refresh();
      return;
    }
    setDone(res.data);
    router.refresh();
  }

  const actionLabel = isPoints ? "兌換" : "模擬購買";

  return (
    <>
      {product.canPurchase || done ? (
        <Button size="lg" variant={isPoints ? "primary" : "gold"} onClick={openDialog} disabled={!product.canPurchase} data-testid="open-purchase">
          {isPoints ? <Coins className="size-5" aria-hidden /> : <CreditCard className="size-5" aria-hidden />}
          {product.canPurchase ? `${actionLabel}（${formatPrice(product.priceType, useVip ? discountedPrice(product.priceAmount) : product.priceAmount)}）` : "已持有"}
        </Button>
      ) : (
        <div className="flex flex-col gap-1">
          <Button size="lg" variant="secondary" disabled>
            <Lock className="size-5" aria-hidden /> 無法{actionLabel}
          </Button>
          <p className="text-sm text-amber-200">{product.lockMessage}</p>
        </div>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        dismissible={!pending}
        title={done ? (isPoints ? "兌換成功" : "模擬付款成功") : `確認${actionLabel}`}
        description={done ? undefined : isPoints ? "將從你的積分餘額扣除，兌換不會減少 XP。" : "期末專題展示：此為模擬新台幣交易，不會實際扣款。"}
        footer={
          done ? (
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                關閉
              </Button>
              <LinkButton href="/collection">
                <ShoppingBag className="size-4" aria-hidden /> 前往收藏庫
              </LinkButton>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
                取消
              </Button>
              <Button variant={isPoints ? "primary" : "gold"} onClick={confirm} loading={pending} data-testid="confirm-purchase">
                確認{actionLabel}
              </Button>
            </>
          )
        }
      >
        {done ? (
          <div className="space-y-3 text-sm">
            <Alert tone="success" title={`訂單 #${done.order.id}${done.replayed ? "（重複送出，已回傳原訂單）" : ""}`}>
              已取得「{done.order.itemTitle}」，收藏狀態：{done.asset?.status === "MOCK_ISSUED" ? "模擬 NFT／未上鏈" : done.asset?.status === "ELIGIBLE" ? "待鑄造（可到收藏庫鑄造 NFT）" : "已發放"}。
            </Alert>
            <dl className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3">
              <dt className="text-muted">實付</dt>
              <dd className="text-right font-semibold text-ink">{formatPrice(done.order.priceType, done.order.paidAmount)}</dd>
              {done.order.pointsAwarded > 0 ? (
                <>
                  <dt className="text-muted">消費回饋</dt>
                  <dd className="text-right text-emerald-300">+{done.order.pointsAwarded} 積分／XP</dd>
                </>
              ) : null}
              <dt className="text-muted">目前積分</dt>
              <dd className="text-right text-ink">{done.pointsAfter.toLocaleString("zh-TW")}</dd>
              <dt className="text-muted">累積 XP</dt>
              <dd className="text-right text-ink">{done.xpAfter.toLocaleString("zh-TW")}</dd>
            </dl>
            {done.leveledUp ? <Alert tone="info">恭喜升級為「{done.levelAfter}」！</Alert> : null}
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3">
              <dt className="text-muted">商品</dt>
              <dd className="text-right font-medium text-ink">{product.title}</dd>
              <dt className="text-muted">原價</dt>
              <dd className="text-right text-ink">{formatPrice(product.priceType, product.priceAmount)}</dd>
              {useVip || useCoupon ? (
                <>
                  <dt className="text-muted">{useVip ? "VIP 9 折" : "優惠券 9 折"}</dt>
                  <dd className="text-right text-emerald-300">−{formatTwd(product.priceAmount - paid)}</dd>
                </>
              ) : null}
              <dt className="font-semibold text-ink">{isPoints ? "扣除積分" : "應付（模擬）"}</dt>
              <dd className="text-right text-lg font-bold text-gold">{formatPrice(product.priceType, paid)}</dd>
              {isPoints ? (
                <>
                  <dt className="text-muted">兌換後餘額</dt>
                  <dd className="text-right text-ink">{(points - paid).toLocaleString("zh-TW")} 積分</dd>
                </>
              ) : (
                <>
                  <dt className="text-muted">預計回饋</dt>
                  <dd className="text-right text-emerald-300">+{reward} 積分／XP</dd>
                </>
              )}
            </dl>

            {!isPoints && coupons.length > 0 ? (
              vipActive ? (
                <p className="text-xs text-muted">你是 VIP，已自動套用 9 折；優惠券不可疊加，會保留給你。</p>
              ) : (
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-sm font-medium text-ink">選用優惠券（一次性）</legend>
                  {[{ id: null as number | null, title: "不使用優惠券", expiresAt: "" }, ...coupons].map((c) => (
                    <label
                      key={c.id ?? "none"}
                      className={cx(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2",
                        couponId === c.id ? "border-neon bg-neon/10" : "border-line hover:border-brand/60",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <input type="radio" name="coupon" checked={couponId === c.id} onChange={() => setCouponId(c.id)} className="accent-cyan-400" />
                        {c.title}
                      </span>
                      {c.id !== null ? <Badge tone="gold">至 {formatDate(c.expiresAt)}</Badge> : null}
                    </label>
                  ))}
                </fieldset>
              )
            ) : null}

            <p className="text-xs text-muted">
              每位會員每款商品限取得一次。購買為純外觀收藏，不影響遊戲公平；{isPoints ? "積分不是加密貨幣，不可提領或換現。" : "回饋積分不可提領或換現。"}
            </p>
            {error ? <Alert tone="error">{error}</Alert> : null}
          </div>
        )}
      </Dialog>

      {done && !open ? (
        <p className="mt-2 flex items-center gap-1 text-sm text-emerald-300" role="status">
          <CircleCheck className="size-4" aria-hidden /> 已完成訂單 #{done.order.id}，
          <Link href="/collection" className="underline underline-offset-2">
            到收藏庫查看
          </Link>
        </p>
      ) : null}
    </>
  );
}
