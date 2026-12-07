import { Crown, Wifi } from "lucide-react";
import { ASSET_STATUS_LABEL, type AssetStatus } from "@/lib/domain/catalog";
import type { LevelCode } from "@/lib/domain/levels";
import { LogoMark } from "./Logo";
import { cx } from "@/components/ui/primitives";

const LEVEL_STYLE: Record<LevelCode, { ring: string; glow: string; label: string; text: string }> = {
  BRONZE: { ring: "from-amber-700 via-orange-400 to-amber-800", glow: "shadow-[0_20px_60px_-20px_rgba(212,154,106,0.55)]", label: "BRONZE", text: "text-orange-200" },
  SILVER: { ring: "from-slate-300 via-white to-slate-400", glow: "shadow-[0_20px_60px_-20px_rgba(203,213,225,0.5)]", label: "SILVER", text: "text-slate-100" },
  GOLD: { ring: "from-amber-200 via-gold to-amber-600", glow: "shadow-[0_20px_60px_-20px_rgba(245,199,106,0.6)]", label: "GOLD", text: "text-gold" },
  DIAMOND: { ring: "from-cyan-200 via-neon to-brand", glow: "shadow-[0_20px_60px_-20px_rgba(34,211,238,0.6)]", label: "DIAMOND", text: "text-cyan-100" },
};

/**
 * 會員卡（CSS＋SVG 自製）。等級只顯示於網站，不寫進 NFT metadata；
 * mock 模式顯示 MOCK 編號，鏈上模式只在 CONFIRMED 時顯示真實 tokenId。
 */
export function MemberCard({
  displayName,
  memberNumber,
  level,
  levelName,
  vipActive,
  status,
  mockId,
  tokenId,
  className,
}: {
  displayName: string;
  memberNumber: string;
  level: LevelCode;
  levelName: string;
  vipActive: boolean;
  status: AssetStatus | null;
  mockId: string | null;
  tokenId: string | null;
  className?: string;
}) {
  const s = LEVEL_STYLE[level];
  return (
    <div
      className={cx("relative aspect-[1.586] w-full max-w-md min-w-[16rem] rounded-3xl bg-gradient-to-br p-[2px]", s.ring, s.glow, className)}
      aria-label={`${displayName} 的 GameLink 會員卡，${levelName}`}
      role="img"
    >
      <div className="gl-grid-bg relative flex h-full flex-col justify-between overflow-hidden rounded-[calc(1.5rem-2px)] bg-[linear-gradient(135deg,#1b1240_0%,#0e1a33_55%,#062a35_100%)] p-5">
        <div className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-brand/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-neon/20 blur-3xl" />
        <div className="relative flex items-start justify-between">
          <div className="flex items-center gap-2">
            <LogoMark className="size-9" />
            <div>
              <p className="text-sm font-bold tracking-tight text-ink">GameLink</p>
              <p className="text-[10px] tracking-[0.25em] text-muted">MEMBERSHIP</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className={cx("rounded-full border border-white/20 bg-black/30 px-2.5 py-0.5 text-xs font-bold tracking-widest", s.text)}>
              {s.label}
            </span>
            {vipActive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold/90 px-2 py-0.5 text-[10px] font-bold text-night">
                <Crown className="size-3" aria-hidden /> VIP
              </span>
            ) : null}
          </div>
        </div>
        <div className="relative flex items-center gap-3">
          <div className="h-9 w-12 rounded-md bg-gradient-to-br from-amber-200 to-amber-500 ring-1 ring-amber-700/40" aria-hidden />
          <Wifi className="size-5 rotate-90 text-neon/70" aria-hidden />
        </div>
        <div className="relative flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-ink">{displayName}</p>
            <p className="font-mono text-xs tracking-wider text-muted">{memberNumber}</p>
          </div>
          <div className="text-right text-[10px] leading-tight text-muted">
            <p className={cx("font-semibold", s.text)}>{levelName}</p>
            <p className="mt-0.5 font-mono">
              {status === "CONFIRMED" && tokenId ? `Token #${tokenId}` : mockId ? mockId : status ? ASSET_STATUS_LABEL[status] : "—"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
