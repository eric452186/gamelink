import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { RegisterForm } from "@/components/auth/AuthForms";
import { LogoMark } from "@/components/brand/Logo";
import { getCurrentUser } from "@/lib/auth/current";

export const metadata: Metadata = { title: "註冊" };

const PERKS = [
  "免費數位會員卡（青銅會員起步）",
  "每日任務與冒險挑戰，累積積分與 XP",
  "積分兌換限定外觀，等級越高解鎖越多",
  "可選擇將收藏鑄造為不可轉讓的 NFT（鏈上模式）",
];

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === "ADMIN" ? "/admin" : "/dashboard");
  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-16">
      <div className="gl-card p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <LogoMark className="size-10" />
          <div>
            <h1 className="text-2xl font-bold">建立 GameLink 帳號</h1>
            <p className="text-sm text-muted">註冊只會建立玩家帳號，管理員帳號無法自行註冊。</p>
          </div>
        </div>
        <RegisterForm />
      </div>
      <aside className="gl-card h-fit p-6">
        <h2 className="font-semibold">加入就能獲得</h2>
        <ul className="mt-4 space-y-3 text-sm text-muted">
          {PERKS.map((p) => (
            <li key={p} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-neon" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
        <p className="mt-6 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">
          這是期末專題原型：請勿使用真實個人資料，建議以 example.test 等虛構 Email 註冊。
        </p>
      </aside>
    </div>
  );
}
