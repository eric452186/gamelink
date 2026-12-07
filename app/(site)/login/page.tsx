import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { LoginForm } from "@/components/auth/AuthForms";
import { LogoMark } from "@/components/brand/Logo";
import { Alert } from "@/components/ui/primitives";
import { getCurrentUser } from "@/lib/auth/current";
import { showDemoCredentials } from "@/lib/config";

export const metadata: Metadata = { title: "登入" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; loggedOut?: string }> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(user.role === "ADMIN" ? "/admin" : "/dashboard");
  const demo = showDemoCredentials();
  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-16">
      <div className="gl-card p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <LogoMark className="size-10" />
          <div>
            <h1 className="text-2xl font-bold">登入 GameLink</h1>
            <p className="text-sm text-muted">繼續你的冒險，領取今天的每日登入獎勵。</p>
          </div>
        </div>
        {sp.loggedOut ? (
          <Alert tone="success" className="mb-4">
            已成功登出，session 已撤銷。
          </Alert>
        ) : null}
        <LoginForm next={sp.next} />
      </div>
      <aside className="space-y-4">
        {demo ? (
          <div className="gl-card p-6">
            <h2 className="flex items-center gap-2 font-semibold">
              <KeyRound className="size-4 text-gold" aria-hidden /> Demo 帳號（僅限本機展示）
            </h2>
            <p className="mt-1 text-xs text-muted">帳號皆為虛構的 example.test；密碼在資料庫中以 bcrypt 雜湊保存。</p>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="rounded-xl border border-line bg-night-2 p-3">
                <dt className="text-xs text-muted">主要 demo 玩家（青銅、400 積分）</dt>
                <dd className="mt-1 font-mono text-ink">player@example.test</dd>
                <dd className="font-mono text-ink">GameLinkDemo123!</dd>
              </div>
              <div className="rounded-xl border border-line bg-night-2 p-3">
                <dt className="text-xs text-muted">流失風險玩家（驗證回歸券）</dt>
                <dd className="mt-1 font-mono text-ink">returning@example.test</dd>
                <dd className="font-mono text-ink">GameLinkDemo123!</dd>
              </div>
              <div className="rounded-xl border border-line bg-night-2 p-3">
                <dt className="text-xs text-muted">CRM 管理員</dt>
                <dd className="mt-1 font-mono text-ink">admin@example.test</dd>
                <dd className="font-mono text-ink">GameLinkAdmin123!</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-muted">若尚未建立 demo 資料，請先執行 <code className="text-neon-soft">npm run db:seed</code>。</p>
          </div>
        ) : null}
        <div className="gl-card p-6 text-sm text-muted">
          <p className="font-semibold text-ink">安全說明</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>登入後以 HttpOnly、SameSite=Lax cookie 保存隨機 session token，資料庫只存雜湊。</li>
            <li>連續輸入錯誤密碼會暫時鎖定（15 分鐘內 5 次）。</li>
            <li>GameLink 永遠不會要求你提供錢包私鑰或助記詞。</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
