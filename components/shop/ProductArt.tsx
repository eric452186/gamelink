import Image from "next/image";
import { cx } from "@/components/ui/primitives";
import { RARITY_COLOR, type Rarity } from "@/lib/domain/catalog";

/** 商品／收藏圖（自製 SVG，離線可見），依稀有度加上光暈 */
export function ProductArt({
  src,
  alt,
  rarity,
  className,
  priority = false,
}: {
  src: string;
  alt: string;
  rarity: Rarity;
  className?: string;
  priority?: boolean;
}) {
  const color = RARITY_COLOR[rarity];
  return (
    <div
      className={cx("relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-night-2 ring-1 ring-line", className)}
      style={{ boxShadow: `inset 0 0 60px -18px ${color}` }}
    >
      <Image src={src} alt={alt} width={320} height={320} unoptimized priority={priority} className="h-auto w-4/5 drop-shadow-xl" />
    </div>
  );
}
