import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, Loader2, TriangleAlert } from "lucide-react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "gold" | "cyan";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-brand-strong to-violet-700 text-white shadow-glow hover:from-violet-600 hover:to-violet-800 disabled:from-slate-600 disabled:to-slate-700",
  secondary: "border border-line bg-card-2 text-ink hover:border-brand/60 hover:bg-card",
  ghost: "text-muted hover:bg-card-2 hover:text-ink",
  danger: "border border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25",
  gold: "bg-gradient-to-r from-amber-300 to-gold text-night font-semibold hover:from-amber-200 hover:to-amber-300",
  cyan: "bg-gradient-to-r from-cyan-400 to-neon text-night font-semibold hover:from-cyan-300 hover:to-cyan-300",
};

const SIZE: Record<Size, string> = {
  sm: "h-8 px-3 text-sm gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-base gap-2",
};

const BASE =
  "inline-flex items-center justify-center rounded-xl font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap";

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ComponentProps<"button"> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(BASE, VARIANT[variant], SIZE[size], className)}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function LinkButton({
  variant = "primary",
  size = "md",
  className,
  ...rest
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link {...rest} className={cx(BASE, VARIANT[variant], SIZE[size], className)} />;
}

export function Card({ className, ...rest }: ComponentProps<"section">) {
  return <section {...rest} className={cx("gl-card p-5", className)} />;
}

export function CardTitle({ icon, children, action, className }: { icon?: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("mb-4 flex items-center justify-between gap-3", className)}>
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        {icon ? <span className="text-neon">{icon}</span> : null}
        {children}
      </h2>
      {action}
    </div>
  );
}

type Tone = "neutral" | "brand" | "cyan" | "gold" | "success" | "danger" | "warning";
const TONE: Record<Tone, string> = {
  neutral: "border-line bg-card-2 text-muted",
  brand: "border-brand/40 bg-brand/15 text-brand-soft",
  cyan: "border-neon/40 bg-neon/10 text-neon-soft",
  gold: "border-gold/40 bg-gold/10 text-gold",
  success: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
  danger: "border-rose-400/40 bg-rose-400/10 text-rose-300",
  warning: "border-amber-400/40 bg-amber-400/10 text-amber-300",
};

export function Badge({ tone = "neutral", className, children, title }: { tone?: Tone; className?: string; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE[tone], className)}
    >
      {children}
    </span>
  );
}

export function ProgressBar({ value, label, className }: { value: number; label: string; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className={cx("h-2.5 w-full overflow-hidden rounded-full bg-night-2 ring-1 ring-line", className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div className="h-full rounded-full bg-gradient-to-r from-brand to-neon transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="mb-1 text-xs font-semibold tracking-widest text-neon uppercase">{eyebrow}</p> : null}
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function StatCard({ label, value, hint, icon, accent = "brand" }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; accent?: "brand" | "cyan" | "gold" | "success" }) {
  const ring = { brand: "text-brand-soft", cyan: "text-neon", gold: "text-gold", success: "text-emerald-300" }[accent];
  return (
    <div className="gl-card p-4">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        {icon ? <span className={ring}>{icon}</span> : null}
      </div>
      <div className="mt-2 text-2xl font-bold text-ink">{value}</div>
      {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      {icon ? <div className="mb-3 text-muted">{icon}</div> : null}
      <p className="font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-md text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

type AlertTone = "info" | "success" | "error" | "warning";
export function Alert({ tone = "info", title, children, className }: { tone?: AlertTone; title?: string; children?: ReactNode; className?: string }) {
  const styles: Record<AlertTone, string> = {
    info: "border-neon/30 bg-neon/5 text-neon-soft",
    success: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    error: "border-rose-400/40 bg-rose-500/10 text-rose-200",
    warning: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  };
  const Icon = { info: Info, success: CircleCheck, error: CircleAlert, warning: TriangleAlert }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex gap-3 rounded-xl border px-4 py-3 text-sm", styles[tone], className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div> : null}
      </div>
    </div>
  );
}

export function SimBadge({ className }: { className?: string }) {
  return (
    <Badge tone="warning" className={className} title="期末專題展示：所有金額為模擬新台幣，不會實際扣款">
      模擬交易
    </Badge>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("gl-skeleton", className)} aria-hidden />;
}
