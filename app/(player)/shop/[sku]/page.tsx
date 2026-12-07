import { ArrowLeft, CheckCircle2, Crown, Package, ShieldCheck, XCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PriceTag, RarityBadge } from "@/components/shop/ProductCard";
import { ProductArt } from "@/components/shop/ProductArt";
import { PurchaseButton } from "@/components/shop/PurchaseButton";
import { Badge, Card, ProgressBar, SimBadge } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { CATEGORY_LABEL, cashRewardPoints } from "@/lib/domain/catalog";
import { levelFromXp, meetsLevel } from "@/lib/domain/levels";
import { getShopProductBySku, listAvailableCoupons } from "@/lib/services/shop";
import { isVipActive } from "@/lib/services/users";

export const metadata: Metadata = { title: "商品詳情" };

function Req({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-label="符合" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-rose-300" aria-label="不符合" />}
      <span className={ok ? "text-ink" : "text-rose-200"}>{children}</span>
    </li>
  );
}

export default async function ProductPage({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  if (!/^[A-Z0-9-]{3,40}$/.test(sku)) notFound();
  const user = await requirePlayer(`/shop/${sku}`);
  const now = new Date();
  const p = getShopProductBySku(user.id, sku, now);
  if (!p) notFound();
  const vip = isVipActive(user.vipExpiresAt, now);
  const coupons = p.priceType === "TWD" ? listAvailableCoupons(user.id, now) : [];
  const sold = p.initialSupply - p.stockRemaining;
  const myLevel = levelFromXp(user.xp);
  const effective = p.vipPrice ?? p.priceAmount;

  return (
    <div className="space-y-6">
      <Link href="/shop" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> 返回商城
      </Link>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <ProductArt src={p.imagePath} alt={`${p.title} 的商品圖`} rarity={p.rarity} priority className="mx-auto max-w-xs lg:max-w-none" />
        </Card>

        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap gap-2">
              <RarityBadge rarity={p.rarity} />
              <Badge>{CATEGORY_LABEL[p.category]}</Badge>
              {p.vipOnly ? <Badge tone="gold">VIP 限定</Badge> : null}
              {p.priceType === "TWD" ? <SimBadge /> : null}
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink">{p.title}</h1>
            <p className="mt-2 text-muted">{p.description}</p>
          </div>

          <Card>
            <PriceTag p={p} large />
            <p className="mt-1 text-sm text-muted">
              {p.priceType === "POINTS"
                ? `以 ${p.priceAmount} 積分兌換；兌換不會減少 XP。`
                : `模擬新台幣付款；實付每 NT$10 回饋 1 積分與 1 XP（本商品約 +${cashRewardPoints(effective)}）。`}
            </p>
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-xs text-muted">
                <span className="inline-flex items-center gap-1">
                  <Package className="size-3.5" aria-hidden /> 剩餘 {p.stockRemaining}／{p.initialSupply}
                </span>
                <span>已售 {sold}</span>
              </div>
              <ProgressBar value={(p.stockRemaining / Math.max(1, p.initialSupply)) * 100} label="剩餘庫存比例" />
            </div>
            <div className="mt-5">
              <PurchaseButton product={p} coupons={coupons} vipActive={vip} points={user.points} />
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 font-semibold text-ink">
              <ShieldCheck className="size-4 text-neon" aria-hidden /> 取得條件（伺服器端驗證）
            </h2>
            <ul className="space-y-2 text-sm">
              <Req ok={meetsLevel(user.xp, p.minLevel)}>
                等級門檻：{p.minLevelName}以上（你目前是{myLevel.name}）
              </Req>
              {p.vipOnly ? <Req ok={vip}>VIP 會員限定</Req> : null}
              <Req ok={!p.owned}>每位會員限取得一次{p.owned ? "（你已持有）" : ""}</Req>
              <Req ok={p.stockRemaining > 0}>庫存：{p.stockRemaining > 0 ? `尚有 ${p.stockRemaining} 件` : "已售罄"}</Req>
              {p.priceType === "POINTS" ? (
                <Req ok={user.points >= p.priceAmount}>
                  積分：需要 {p.priceAmount}，你有 {user.points.toLocaleString("zh-TW")}
                </Req>
              ) : null}
            </ul>
            <p className="mt-4 flex items-start gap-2 text-xs text-muted">
              <Crown className="mt-0.5 size-3.5 shrink-0 text-gold" aria-hidden />
              取得後會出現在收藏庫；{p.priceType === "TWD" ? "VIP 與優惠券皆為 9 折且不疊加。" : "積分不是加密貨幣，不可提領或換現。"}沒有交易市場，不可轉售或提領。
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
