import { Coins, Crown, PackageSearch, TicketPercent } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/shop/ProductCard";
import { Alert, EmptyState, LinkButton, PageHeader, SimBadge, cx } from "@/components/ui/primitives";
import { requirePlayer } from "@/lib/auth/current";
import { CATEGORY_LABEL, CATEGORY_ORDER, type Category } from "@/lib/domain/catalog";
import { listAvailableCoupons, listShopProducts } from "@/lib/services/shop";
import { isVipActive } from "@/lib/services/users";

export const metadata: Metadata = { title: "商城" };

type Pay = "ALL" | "POINTS" | "TWD";

function chipHref(category: string, pay: Pay) {
  const q = new URLSearchParams();
  if (category !== "ALL") q.set("category", category);
  if (pay !== "ALL") q.set("pay", pay);
  const s = q.toString();
  return s ? `/shop?${s}` : "/shop";
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
        active ? "border-neon bg-neon/15 text-ink" : "border-line text-muted hover:border-brand/60 hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ category?: string; pay?: string }> }) {
  const user = await requirePlayer("/shop");
  const sp = await searchParams;
  const category = (CATEGORY_ORDER as readonly string[]).includes(sp.category ?? "") ? (sp.category as Category) : "ALL";
  const pay: Pay = sp.pay === "POINTS" || sp.pay === "TWD" ? sp.pay : "ALL";
  const now = new Date();
  const all = listShopProducts(user.id, now);
  const products = all.filter((p) => (category === "ALL" || p.category === category) && (pay === "ALL" || p.priceType === pay));
  const vip = isVipActive(user.vipExpiresAt, now);
  const coupons = listAvailableCoupons(user.id, now);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="商城"
        title="限定外觀與數位收藏"
        description="積分兌換或以模擬新台幣購買。商品皆為純外觀收藏，不影響遊戲公平；每位會員每款限取得一次。"
        actions={
          <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2/60 px-3 py-2 text-sm">
            <Coins className="size-4 text-neon" aria-hidden />
            <span className="text-muted">我的積分</span>
            <strong className="text-ink">{user.points.toLocaleString("zh-TW")}</strong>
            <SimBadge className="ml-1" />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {vip ? (
          <Alert tone="success" title="VIP 生效中">
            NT$ 商品結帳自動 9 折（整數四捨五入）；優惠券不可與 VIP 疊加。
          </Alert>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-sm text-amber-100">
              <Crown className="size-4 text-gold" aria-hidden /> VIP 月卡 NT$149／30 天：所有 NT$ 商品 9 折
            </p>
            <LinkButton href="/membership#vip" size="sm" variant="gold">
              了解 VIP
            </LinkButton>
          </div>
        )}
        {coupons.length > 0 ? (
          <Alert tone="info" title={`你有 ${coupons.length} 張一次性九折券`}>
            <span className="inline-flex items-center gap-1">
              <TicketPercent className="size-4" aria-hidden /> 購買 NT$ 商品時可在確認視窗選用{vip ? "（VIP 期間不疊加，券會保留）" : ""}。
            </span>
          </Alert>
        ) : null}
      </div>

      <div className="space-y-3">
        <nav aria-label="商品分類" className="flex flex-wrap gap-2">
          <Chip href={chipHref("ALL", pay)} active={category === "ALL"}>
            全部分類
          </Chip>
          {CATEGORY_ORDER.map((c) => (
            <Chip key={c} href={chipHref(c, pay)} active={category === c}>
              {CATEGORY_LABEL[c]}
            </Chip>
          ))}
        </nav>
        <nav aria-label="付款方式" className="flex flex-wrap gap-2">
          <Chip href={chipHref(category, "ALL")} active={pay === "ALL"}>
            全部付款方式
          </Chip>
          <Chip href={chipHref(category, "POINTS")} active={pay === "POINTS"}>
            積分兌換
          </Chip>
          <Chip href={chipHref(category, "TWD")} active={pay === "TWD"}>
            NT$ 模擬購買
          </Chip>
        </nav>
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={<PackageSearch className="size-6" aria-hidden />}
          title="這個條件下沒有上架商品"
          description="換個分類或付款方式看看。"
          action={<LinkButton href="/shop" variant="secondary">清除篩選</LinkButton>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </div>
  );
}
