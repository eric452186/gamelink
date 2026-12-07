import { Activity, BookOpen, Coins, Crown, Hexagon, Megaphone, Receipt, RotateCcw, ShoppingBag, Trophy, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DauChart, LevelDonut, RevenueChart, SegmentBars } from "@/components/admin/charts";
import { Badge, Card, CardTitle, EmptyState, LinkButton, PageHeader, SimBadge, StatCard } from "@/components/ui/primitives";
import { DataTable, Td, Th } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/current";
import { getPublicNftConfig } from "@/lib/config";
import { formatPrice, formatTwd } from "@/lib/domain/catalog";
import { getAdminMetrics } from "@/lib/services/crm";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "CRM 總覽" };

const int = (n: number) => n.toLocaleString("zh-TW");
const pct = (v: number | null) => (v === null ? "N/A" : `${(v * 100).toFixed(1)}%`);

const DEFINITIONS: { term: string; text: string }[] = [
  { term: "會員總數", text: "角色為玩家的帳號數，不含管理員。" },
  { term: "今日活躍（DAU）", text: "今天（台北日期）有登入紀錄的不重複玩家數。" },
  { term: "7 日活躍／活躍率", text: "最近 7 個台北日期（含今天）至少登入一次的玩家；活躍率 = 7 日活躍 ÷ 會員總數。活躍率不是留存率。" },
  { term: "模擬營收", text: "已完成的 NT$ 商品與 VIP 訂單實付金額（扣除 VIP／優惠券折扣後）；積分兌換不計入。皆為模擬交易，不代表真實收入。" },
  { term: "積分兌換消耗", text: "已完成積分訂單的實付積分合計。積分不是加密貨幣，不可提領或換現。" },
  { term: "7 日回訪率", text: "cohort＝註冊日 D0 的玩家；D1–D7 任一天有登入即算回訪；只計已走完 7 日觀察期的玩家（分母）。" },
  { term: "NFT 資格／上鏈", text: "資格是資料庫中的收藏紀錄；模擬模式顯示 MOCK 編號，只有鏈上模式經交易收據、事件與 ownerOf 核對後才算「已上鏈確認」。" },
];

export default async function AdminHomePage() {
  await requireAdmin("/admin");
  const now = new Date();
  const m = getAdminMetrics(now);
  const nftMode = getPublicNftConfig().mode;
  const maxTop = Math.max(1, ...m.topProducts.map((p) => p.count));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="營運儀表板"
        title="CRM 總覽"
        description={
          <>
            即時查詢展示資料庫（台北日期 {m.today}，更新於 {formatDateTime(m.generatedAt)}）。所有金額皆為模擬新台幣。
          </>
        }
        actions={
          <>
            <LinkButton href="/admin/campaigns">
              <Megaphone className="size-4" aria-hidden /> 建立行銷活動
            </LinkButton>
            <LinkButton href="/admin/members" variant="secondary">
              <Users className="size-4" aria-hidden /> 會員管理
            </LinkButton>
          </>
        }
      />

      <section aria-label="關鍵指標" className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-6" data-testid="kpi">
        <StatCard label="會員總數" value={int(m.totalMembers)} hint={`近 7 日新會員 ${int(m.newMembers7)}`} icon={<Users className="size-4" aria-hidden />} />
        <StatCard
          label="今日活躍（DAU）"
          value={int(m.todayActive)}
          hint={`7 日活躍 ${int(m.active7)}（${pct(m.activeRate7)}）`}
          icon={<Activity className="size-4" aria-hidden />}
          accent="cyan"
        />
        <StatCard
          label="累積模擬營收"
          value={<span data-testid="kpi-revenue">{formatTwd(m.revenueTotal)}</span>}
          hint={`近 7 日 ${formatTwd(m.revenue7Total)}`}
          icon={<Coins className="size-4" aria-hidden />}
          accent="gold"
        />
        <StatCard
          label="完成訂單"
          value={int(m.cashOrders + m.pointsOrders)}
          hint={`NT$ ${int(m.cashOrders)} 筆｜積分 ${int(m.pointsOrders)} 筆`}
          icon={<Receipt className="size-4" aria-hidden />}
        />
        <StatCard label="VIP 生效中" value={int(m.vipActive)} hint="VIP 與忠誠等級分開計算" icon={<Crown className="size-4" aria-hidden />} accent="gold" />
        <StatCard label="積分兌換消耗" value={int(m.pointsRedeemed)} hint="已完成積分訂單合計" icon={<ShoppingBag className="size-4" aria-hidden />} accent="success" />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <RevenueChart data={m.revenue7d} />
        <DauChart data={m.dau7d} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <LevelDonut data={m.levelDistribution} total={m.totalMembers} />
        <SegmentBars data={m.segments} total={m.totalMembers} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle
            icon={<Hexagon className="size-4" aria-hidden />}
            action={
              <Link href="/admin/nfts" className="text-sm text-neon hover:underline">
                NFT 發放明細
              </Link>
            }
          >
            NFT 發放狀態
          </CardTitle>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              { label: "收藏資格（總數）", value: m.nft.entitlements, hint: "資料庫中的資產紀錄" },
              { label: "模擬發放（MOCK）", value: m.nft.mockIssued, hint: "未上鏈" },
              { label: "待鑄造", value: m.nft.eligible, hint: "鏈上模式可鑄造" },
              { label: "鑄造中", value: m.nft.pending, hint: "已送出交易，等待確認" },
              { label: "已上鏈確認", value: m.nft.confirmed, hint: "收據＋事件＋ownerOf 核對" },
              { label: "鑄造失敗", value: m.nft.failed, hint: "可由後台重試或對帳" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-line bg-night-2/50 p-3">
                <dt className="text-xs text-muted">{s.label}</dt>
                <dd className="mt-1 text-xl font-bold text-ink">{int(s.value)}</dd>
                <dd className="text-xs text-muted">{s.hint}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">
            目前模式：<Badge tone={nftMode === "mock" ? "warning" : "cyan"}>{nftMode === "mock" ? "模擬 NFT（NFT_MODE=mock）" : "鏈上模式（NFT_MODE=chain）"}</Badge>
            ；「收藏資格」不等於鏈上 NFT 數量。
          </p>
        </Card>

        <Card>
          <CardTitle icon={<RotateCcw className="size-4" aria-hidden />}>7 日回訪率（選做）</CardTitle>
          <p className="text-4xl font-bold text-ink" data-testid="retention-rate">
            {pct(m.retention.rate)}
          </p>
          <p className="mt-1 text-sm text-muted">
            {m.retention.cohortSize > 0 ? `${int(m.retention.returned)} ／ ${int(m.retention.cohortSize)} 位已滿觀察期的新註冊玩家在 D1–D7 回訪` : "目前沒有已滿 7 日觀察期的新註冊玩家"}
          </p>
          <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">{m.retention.note}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle icon={<Trophy className="size-4" aria-hidden />}>熱銷商品</CardTitle>
          {m.topProducts.length === 0 ? (
            <EmptyState title="尚無商品訂單" description="玩家兌換或模擬購買後會依完成訂單數排序。" />
          ) : (
            <ol className="space-y-3">
              {m.topProducts.map((p, i) => (
                <li key={p.productId}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-ink">
                      <span className="mr-1.5 text-muted tabular-nums">{i + 1}.</span>
                      {p.title}
                    </span>
                    <span className="shrink-0 text-muted tabular-nums">{int(p.count)} 筆</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-full bg-night-2" aria-hidden>
                      <div className="h-2 rounded-full bg-[#338ced]" style={{ width: `${(p.count / maxTop) * 100}%` }} />
                    </div>
                    <span className="w-16 shrink-0 text-right text-xs text-muted">{p.priceType === "POINTS" ? "積分兌換" : "NT$ 購買"}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <CardTitle
            icon={<Receipt className="size-4" aria-hidden />}
            action={
              <div className="flex items-center gap-3">
                <SimBadge />
                <Link href="/admin/orders" className="text-sm text-neon hover:underline">
                  全部訂單
                </Link>
              </div>
            }
          >
            最近交易
          </CardTitle>
          {m.recentOrders.length === 0 ? (
            <EmptyState title="尚無訂單" />
          ) : (
            <DataTable caption="最近交易" tableClassName="min-w-[520px]">
              <thead>
                <tr>
                  <Th>時間</Th>
                  <Th>會員</Th>
                  <Th>品項</Th>
                  <Th className="text-right">實付</Th>
                </tr>
              </thead>
              <tbody>
                {m.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <Td className="whitespace-nowrap text-muted">{formatDateTime(o.createdAt)}</Td>
                    <Td>
                      <Link href={`/admin/members/${o.userId}`} className="text-ink hover:text-neon hover:underline">
                        {o.memberName}
                      </Link>
                      <span className="block text-xs break-all text-muted">{o.memberEmail}</span>
                    </Td>
                    <Td>
                      {o.itemTitle}
                      <span className="block text-xs text-muted">
                        #{o.id}｜{o.kind === "VIP" ? "VIP 方案" : o.priceType === "POINTS" ? "積分兌換" : "NT$（模擬）"}
                      </span>
                    </Td>
                    <Td className="text-right font-semibold whitespace-nowrap tabular-nums">{formatPrice(o.priceType, o.paidAmount)}</Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle icon={<BookOpen className="size-4" aria-hidden />}>指標定義</CardTitle>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm md:grid-cols-2">
          {DEFINITIONS.map((d) => (
            <div key={d.term}>
              <dt className="font-medium text-ink">{d.term}</dt>
              <dd className="mt-0.5 text-muted">{d.text}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
