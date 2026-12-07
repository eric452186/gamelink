import { useId } from "react";
import { cx } from "@/components/ui/primitives";

/** 自製 Logo：遊戲手把＋鏈結（純 SVG，離線可見）。 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <linearGradient id={`gl-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <path
        d="M19 15h26c8.3 0 14.6 6.5 15.4 14.8l1.5 15.6c.6 6.3-7.2 9.7-11.5 5L44 44H20l-6.4 6.4c-4.3 4.7-12.1 1.3-11.5-5l1.5-15.6C4.4 21.5 10.7 15 19 15z"
        fill={`url(#gl-${id})`}
      />
      <g fill="none" stroke="#080D1B" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30.5 26.5h-4.8a5 5 0 0 0 0 10h4.8" />
        <path d="M33.5 36.5h4.8a5 5 0 0 0 0-10h-4.8" />
        <path d="M27.5 31.5h9" />
      </g>
      <circle cx="13.5" cy="27" r="2.2" fill="#080D1B" opacity=".55" />
      <circle cx="50.5" cy="27" r="2.2" fill="#080D1B" opacity=".55" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <LogoMark className="size-8 drop-shadow-[0_0_12px_rgba(139,92,246,0.45)]" />
      {compact ? null : (
        <span className="text-lg font-bold tracking-tight">
          Game<span className="text-neon">Link</span>
        </span>
      )}
    </span>
  );
}
