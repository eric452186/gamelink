import { Lock } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/primitives";
import { CATEGORY_LABEL, RARITY_COLOR, RARITY_LABEL, formatPrice, formatTwd, type Rarity } from "@/lib/domain/catalog";
import type { ShopProduct } from "@/lib/services/shop";
import { ProductArt } from "./ProductArt";

export function RarityBadge({ rarity }: { rarity: Rarity }) {
  const c = RARITY_COLOR[rarity];
  return (
    <span
      className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"
      style={{ color: c, borderColor: `${c}66`, backgroundColor: `${c}1a` }}
    >
      {RARITY_LABEL[rarity]}
    </span>
  );
}

export function PriceTag({ p, large = false }: { p: Pick<ShopProduct, "priceType" | "priceAmount" | "vipPrice">; large?: boolean }) {
  const size = large ? "text-3xl" : "text-lg";
  if (p.vipPrice !== null) {
    return (
      <div className="flex flex-wrap items-baseline gap-2">
        <span className={`${size} font-bold text-gold`}>{formatTwd(p.vipPrice)}</span>
        <s className="text-sm text-muted">{formatTwd(p.priceAmount)}</s>
        <Badge tone="gold">VIP 9 折</Badge>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className={`${size} font-bold ${p.priceType === "POINTS" ? "text-neon-soft" : "text-gold"}`}>{formatPrice(p.priceType, p.priceAmount)}</span>
      <span className="text-xs text-muted">{p.priceType === "POINTS" ? "積分兌換" : "模擬 NT$ 購買"}</span>
    </div>
  );
}

export function ProductCard({ p }: { p: ShopProduct }) {
  return (
    <Link
      href={`/shop/${p.sku}`}
      className="gl-card group flex flex-col p-4 transition hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-glow"
      data-testid={`product-${p.sku}`}
    >
      <ProductArt src={p.imagePath} alt="" rarity={p.rarity} />
      <div className="mt-3 flex flex-wrap gap-1.5">
        <RarityBadge rarity={p.rarity} />
        <Badge>{CATEGORY_LABEL[p.category]}</Badge>
        {p.minLevel !== "BRONZE" ? <Badge tone="brand">{p.minLevelName}以上</Badge> : null}
        {p.vipOnly ? <Badge tone="gold">VIP 限定</Badge> : null}
      </div>
      <h3 className="mt-2 font-semibold text-ink group-hover:text-white">{p.title}</h3>
      <div className="mt-1">
        <PriceTag p={p} />
      </div>
      <p className="mt-1 text-xs text-muted">
        庫存 {p.stockRemaining}／{p.initialSupply}
        {p.popularity > 0 ? `｜${p.popularity} 人已取得` : ""}
      </p>
      <div className="mt-auto pt-3">
        {p.owned ? (
          <Badge tone="success">已持有</Badge>
        ) : p.lockMessage ? (
          <p className="flex items-center gap-1 text-xs text-amber-200">
            <Lock className="size-3.5" aria-hidden /> {p.lockMessage}
          </p>
        ) : (
          <p className="text-xs text-emerald-300">可{p.priceType === "POINTS" ? "兌換" : "購買"} → 查看詳情</p>
        )}
      </div>
    </Link>
  );
}
