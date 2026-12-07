import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { LinkButton } from "@/components/ui/primitives";
import { getCurrentUser } from "@/lib/auth/current";

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const home = user ? (user.role === "ADMIN" ? "/admin" : "/dashboard") : null;
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/60 bg-night/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="GameLink 首頁">
            <Logo />
          </Link>
          <nav aria-label="網站導覽" className="flex items-center gap-1 sm:gap-2">
            <Link href="/#benefits" className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink sm:inline-block">
              會員權益
            </Link>
            <Link href="/#business" className="hidden rounded-lg px-3 py-2 text-sm text-muted hover:text-ink md:inline-block">
              商業模式
            </Link>
            {home ? (
              <LinkButton href={home} size="sm">
                {user?.role === "ADMIN" ? "進入後台" : "進入會員中心"}
              </LinkButton>
            ) : (
              <>
                <LinkButton href="/login" variant="ghost" size="sm">
                  登入
                </LinkButton>
                <LinkButton href="/register" size="sm">
                  開始冒險
                </LinkButton>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-line/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© GameLink（虛構遊戲品牌）｜金融科技期末專題原型，所有資料與交易皆為虛構／模擬。</p>
          <p>積分不是加密貨幣，不可提領或轉換現金；收藏品不保證任何投資回報。</p>
        </div>
      </footer>
    </>
  );
}
