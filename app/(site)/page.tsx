import {
  BadgeCheck,
  BarChart3,
  Crown,
  Gem,
  Gift,
  HeartHandshake,
  ListChecks,
  Megaphone,
  Repeat,
  Rocket,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingDown,
  UserPlus,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import { LogoMark } from "@/components/brand/Logo";
import { LinkButton } from "@/components/ui/primitives";
import { LEVELS } from "@/lib/domain/levels";

const FEATURES = [
  {
    icon: ListChecks,
    title: "任務與冒險",
    text: "每日登入、世界觀冒險問答、星門解謎與連續登入挑戰，完成即得積分與 XP。",
    href: "/tasks",
  },
  {
    icon: Store,
    title: "積分商城",
    text: "用積分兌換限定外觀，或以模擬 NT$ 購買收藏；等級越高解鎖越多限定商品。",
    href: "/shop",
  },
  {
    icon: Gem,
    title: "數位收藏庫",
    text: "會員卡、成就徽章與商城收藏集中管理；可選擇鑄造為不可轉讓的 ERC-721 NFT。",
    href: "/collection",
  },
];

const BUSINESS = [
  { icon: Sparkles, title: "限定外觀", text: "純外觀收藏，不影響競技公平。" },
  { icon: Gift, title: "付費收藏品", text: "限量供應，與資料庫庫存一一對應。" },
  { icon: Crown, title: "VIP 月費", text: "NT$149／30 天，NT$ 商品享 9 折（模擬）。" },
  { icon: HeartHandshake, title: "品牌聯名（未來）", text: "以會員分群精準推播聯名活動。" },
];

const CRM_GOALS = [
  { icon: UserPlus, label: "獲客" },
  { icon: Repeat, label: "維繫" },
  { icon: BadgeCheck, label: "提升忠誠" },
  { icon: Sparkles, label: "個人化推薦" },
  { icon: Megaphone, label: "挽回流失" },
  { icon: BarChart3, label: "創造收入" },
];

export default function HomePage() {
  return (
    <div className="overflow-hidden">
      {/* Hero */}
      <section className="relative">
        <div className="gl-grid-bg pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="relative mx-auto grid grid-cols-1 max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-medium text-brand-soft">
              <Rocket className="size-3.5" aria-hidden /> NFT 會員獎勵 × 遊戲 CRM
            </p>
            <h1 className="text-4xl leading-tight font-black tracking-tight sm:text-5xl lg:text-6xl">
              <span className="gl-gradient-text">每一次冒險，</span>
              <br />
              都值得被收藏。
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              GameLink 把你在遊戲中的每一次參與，轉化成看得見的會員等級、可兌換的福利與可驗證所有權的數位收藏；
              營運端則透過 CRM 分群與個人化行銷，找回逐漸流失的玩家。
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/register" size="lg">
                <Rocket className="size-4" aria-hidden /> 開始冒險（免費會員卡）
              </LinkButton>
              <LinkButton href="/login" size="lg" variant="secondary">
                我已經有帳號
              </LinkButton>
            </div>
            <p className="mt-4 text-xs text-muted">會員卡免費；消費可獲積分但不保證任何投資回報。所有付款皆為模擬新台幣交易。</p>
          </div>

          <div className="relative mx-auto w-full max-w-lg">
            <div className="absolute -inset-10 rounded-full bg-brand/20 blur-3xl" aria-hidden />
            <div className="relative grid grid-cols-3 gap-4">
              {[
                { src: "/items/legend-weapon.svg", alt: "傳說武器外觀" },
                { src: "/items/starnight-knight.svg", alt: "星夜騎士造型" },
                { src: "/items/golden-dragon-badge.svg", alt: "黃金龍徽章" },
                { src: "/items/star-traveler.svg", alt: "星際旅者造型" },
                { src: "/items/adventurer-badge.svg", alt: "冒險者徽章" },
                { src: "/items/diamond-genesis-badge.svg", alt: "鑽石創世徽章" },
              ].map((it, i) => (
                <div
                  key={it.src}
                  className={`gl-card overflow-hidden p-1.5 ${i % 2 === 1 ? "translate-y-6" : ""}`}
                >
                  <Image src={it.src} alt={it.alt} width={200} height={200} className="h-auto w-full rounded-xl" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 問題與定位 */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="gl-card p-6 md:col-span-1">
            <TrendingDown className="size-6 text-rose-300" aria-hidden />
            <h2 className="mt-3 text-xl font-bold">玩家流失的痛點</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              線上遊戲玩家投入的時間與消費，常常在離開遊戲後就「歸零」。缺乏可累積、可展示的回饋，讓玩家容易流失，營運端也難以辨識誰正在離開。
            </p>
          </div>
          <div className="gl-card p-6 md:col-span-2">
            <ShieldCheck className="size-6 text-neon" aria-hidden />
            <h2 className="mt-3 text-xl font-bold">GameLink 的解法</h2>
            <ul className="mt-3 grid grid-cols-1 gap-3 text-sm text-muted sm:grid-cols-2">
              <li>✦ 免費數位會員卡：註冊即發放，等級隨 XP 成長。</li>
              <li>✦ 積分帳本：每筆加扣都有紀錄，可兌換限定外觀。</li>
              <li>✦ 可驗證所有權：可選擇鑄造不可轉讓的 ERC-721 NFT。</li>
              <li>✦ CRM 分群：新會員、活躍、高價值、流失風險、VIP。</li>
              <li>✦ 個人化推薦：依偏好與熱門度推薦，並說明理由。</li>
              <li>✦ 站內行銷：回歸券、九折券，追蹤已讀與轉換。</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 會員權益 */}
      <section id="benefits" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-bold sm:text-3xl">會員分級權益</h2>
        <p className="mt-2 text-sm text-muted">等級完全由累積 XP 決定，XP 不會因兌換而減少；VIP 是獨立的付費方案。</p>
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LEVELS.map((l) => (
            <div key={l.code} className="gl-card p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold" style={{ color: l.color }}>
                  {l.name}
                </h3>
                <LogoMark className="size-6 opacity-80" />
              </div>
              <p className="mt-1 text-xs text-muted">
                {l.nextXp ? `${l.minXp}–${l.nextXp - 1} XP` : `${l.minXp} XP 以上`}
              </p>
              <ul className="mt-3 space-y-1.5 text-sm text-muted">
                {l.perks.map((p) => (
                  <li key={p}>• {p}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* 功能 */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-bold sm:text-3xl">任務、商城、收藏一次到位</h2>
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="gl-card p-6">
              <f.icon className="size-6 text-neon" aria-hidden />
              <h3 className="mt-3 text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{f.text}</p>
              <LinkButton href={f.href} variant="secondary" size="sm" className="mt-4">
                前往{f.title}
              </LinkButton>
            </div>
          ))}
        </div>
      </section>

      {/* 商業模式 */}
      <section id="business" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-12 sm:px-6">
        <div className="gl-card relative overflow-hidden p-6 sm:p-10">
          <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-neon/10 blur-3xl" aria-hidden />
          <h2 className="text-2xl font-bold sm:text-3xl">商業模式亮點</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            會員卡免費以降低加入門檻；收入來自限定外觀、付費收藏品、VIP 月費與未來的品牌聯名。積分是忠誠度工具，不是加密貨幣，不可提領或換現。
          </p>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {BUSINESS.map((b) => (
              <div key={b.title} className="rounded-2xl border border-line bg-night-2/60 p-4">
                <b.icon className="size-5 text-gold" aria-hidden />
                <p className="mt-2 font-semibold">{b.title}</p>
                <p className="mt-1 text-sm text-muted">{b.text}</p>
              </div>
            ))}
          </div>
          <h3 className="mt-10 text-lg font-semibold">CRM 目標</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {CRM_GOALS.map((g) => (
              <li key={g.label} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-2 px-3 py-1.5 text-sm">
                <g.icon className="size-4 text-neon" aria-hidden /> {g.label}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <LinkButton href="/register" size="lg">
              <Wallet className="size-4" aria-hidden /> 免費領取會員卡
            </LinkButton>
            <p className="text-xs text-muted">本頁為原型展示；實際效益需正式上線後以數據驗證。</p>
          </div>
        </div>
      </section>
    </div>
  );
}
