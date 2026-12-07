import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { LinkButton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "權限不足" };

export default function ForbiddenPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <ShieldAlert className="mx-auto size-12 text-rose-300" aria-hidden />
      <p className="mt-4 text-sm font-semibold tracking-widest text-rose-300">403</p>
      <h1 className="mt-1 text-2xl font-bold">權限不足</h1>
      <p className="mt-2 text-sm text-muted">CRM 後台僅限管理員帳號使用。玩家帳號請回到會員中心。</p>
      <div className="mt-6 flex justify-center gap-3">
        <LinkButton href="/dashboard">回到會員中心</LinkButton>
        <LinkButton href="/login" variant="secondary">
          切換帳號
        </LinkButton>
      </div>
    </div>
  );
}
