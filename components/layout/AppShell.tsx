"use client";

import {
  BarChart3,
  Bell,
  Coins,
  Crown,
  Gem,
  Hexagon,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Menu,
  Package,
  Receipt,
  ShieldCheck,
  Store,
  User,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { cx } from "@/components/ui/primitives";
import { LogoutButton } from "./LogoutButton";

const PLAYER_NAV = [
  { href: "/dashboard", label: "玩家總覽", icon: LayoutDashboard },
  { href: "/membership", label: "會員權益", icon: Crown },
  { href: "/tasks", label: "任務挑戰", icon: ListChecks },
  { href: "/shop", label: "商城", icon: Store },
  { href: "/collection", label: "收藏庫", icon: Gem },
  { href: "/profile", label: "個人資料", icon: User },
];

const ADMIN_NAV = [
  { href: "/admin", label: "CRM 總覽", icon: BarChart3 },
  { href: "/admin/members", label: "會員管理", icon: Users },
  { href: "/admin/products", label: "商品管理", icon: Package },
  { href: "/admin/orders", label: "訂單管理", icon: Receipt },
  { href: "/admin/campaigns", label: "行銷活動", icon: Megaphone },
  { href: "/admin/nfts", label: "NFT 發放", icon: Hexagon },
];

export interface ShellUser {
  displayName: string;
  email: string;
  levelName?: string;
  points?: number;
  vipActive?: boolean;
  unread?: number;
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ variant, user, children }: { variant: "player" | "admin"; user: ShellUser; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  // 換頁時自動收合手機選單（render 期間依 pathname 調整 state）
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  const nav = variant === "admin" ? ADMIN_NAV : PLAYER_NAV;

  const navList = (
    <nav aria-label={variant === "admin" ? "後台導覽" : "玩家導覽"}>
      <ul className="flex flex-col gap-1">
        {nav.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                  active
                    ? "bg-gradient-to-r from-brand/30 to-neon/10 font-semibold text-ink ring-1 ring-brand/40"
                    : "text-muted hover:bg-card-2 hover:text-ink",
                )}
              >
                <Icon className={cx("size-4.5", active ? "text-neon" : "")} aria-hidden />
                {item.label}
                {item.href === "/dashboard" && user.unread ? (
                  <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">
                    <Bell className="size-3" aria-hidden />
                    {user.unread}
                    <span className="sr-only">則未讀通知</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  const userBox = (
    <div className="rounded-2xl border border-line bg-card-2/70 p-3">
      <div className="flex items-center gap-2">
        <div className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-brand to-neon text-sm font-bold text-night">
          {user.displayName.slice(0, 1)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{user.displayName}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
      </div>
      {variant === "player" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-night px-2 py-0.5 text-gold">{user.levelName}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-night px-2 py-0.5 text-neon-soft">
            <Coins className="size-3" aria-hidden />
            {user.points?.toLocaleString("zh-TW")} 積分
          </span>
          {user.vipActive ? <span className="rounded-full bg-gold/90 px-2 py-0.5 font-bold text-night">VIP</span> : null}
        </div>
      ) : (
        <p className="mt-2 inline-flex items-center gap-1 text-xs text-neon-soft">
          <ShieldCheck className="size-3.5" aria-hidden /> 管理員（CRM 後台）
        </p>
      )}
      <LogoutButton className="mt-2 w-full" />
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
      {/* 桌面側欄 */}
      <aside className="hidden w-64 shrink-0 flex-col gap-6 border-r border-line/60 px-4 py-6 lg:flex">
        <Link href={variant === "admin" ? "/admin" : "/dashboard"} className="px-2" aria-label="GameLink 首頁">
          <Logo />
        </Link>
        {variant === "admin" ? (
          <p className="px-3 text-xs font-semibold tracking-widest text-neon uppercase">CRM Console</p>
        ) : null}
        {navList}
        <div className="mt-auto">{userBox}</div>
      </aside>

      {/* 手機上方列 + 收合選單 */}
      <div className="sticky top-0 z-30 border-b border-line/60 bg-night/90 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href={variant === "admin" ? "/admin" : "/dashboard"} aria-label="GameLink 首頁">
            <Logo />
          </Link>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm text-ink"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
            {open ? "關閉" : "選單"}
          </button>
        </div>
        {open ? (
          <div id="mobile-nav" className="space-y-4 border-t border-line/60 px-4 py-4">
            {navList}
            {userBox}
          </div>
        ) : null}
      </div>

      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {children}
      </main>
    </div>
  );
}
